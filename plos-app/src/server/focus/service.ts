import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type Focus, type Vision } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { focusDayNumber, focusEndDate, focusEnded } from "@/lib/focus";
import type { UploadSignInput } from "@/lib/validations/attachment";
import type {
  FocusCreateInput,
  FocusUpdateInput,
  VisionCreateInput,
  VisionUpdateInput,
} from "@/lib/validations/focus";
import { assertSaved, atVersion } from "@/lib/versions";
import { inspectImage, removeObjects, signRead, signUpload } from "@/server/storage";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/server/storage/sniff";

/**
 * 90-day focus and the vision board (PRD FR-BRD-05..06, API §7.4). Vision
 * images live in private Storage; only signed URLs reach the client.
 */
const ONE_ACTIVE = "A focus is already active. Complete or abandon it first.";

export interface FocusDto {
  id: string;
  text: string;
  why: string | null;
  startDate: string;
  endDate: string;
  status: Focus["status"];
  /** Derived: day X of 90, and whether day 90 has passed. */
  dayNumber: number;
  ended: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VisionDto {
  id: string;
  title: string;
  icon: string | null;
  imagePath: string | null;
  /** 1-hour signed URL; null without an image or when signing fails. */
  imageUrl: string | null;
  targetDate: string | null;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function toFocusDto(f: Focus, today = todayIst()): FocusDto {
  const startDate = fromDbDate(f.startDate);
  const endDate = fromDbDate(f.endDate);
  return {
    id: f.id,
    text: f.text,
    why: f.why,
    startDate,
    endDate,
    status: f.status,
    dayNumber: focusDayNumber(startDate, today),
    ended: focusEnded(endDate, today),
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

const isUnique = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

// Focus

export async function getActiveFocus(userId: string): Promise<FocusDto | null> {
  const focus = await prisma.focus.findFirst({ where: { userId, status: "ACTIVE" } });
  return focus ? toFocusDto(focus) : null;
}

export async function startFocus(userId: string, input: FocusCreateInput): Promise<FocusDto> {
  try {
    const focus = await prisma.focus.create({
      data: {
        userId,
        text: input.text,
        why: input.why ?? null,
        startDate: toDbDate(input.startDate),
        endDate: toDbDate(focusEndDate(input.startDate)),
      },
    });
    return toFocusDto(focus);
  } catch (err) {
    if (isUnique(err)) throw new AppError("CONFLICT", ONE_ACTIVE);
    throw err;
  }
}

export async function updateFocus(
  userId: string,
  id: string,
  input: FocusUpdateInput,
): Promise<FocusDto> {
  const current = await prisma.focus.findFirst({ where: { id, userId }, select: { id: true } });
  if (!current) throw new AppError("NOT_FOUND", "This focus doesn't exist.");
  try {
    return toFocusDto(await prisma.focus.update({ where: { id }, data: input }));
  } catch (err) {
    if (isUnique(err)) throw new AppError("CONFLICT", ONE_ACTIVE);
    throw err;
  }
}

// Visions

async function toVisionDto(v: Vision): Promise<VisionDto> {
  return {
    id: v.id,
    title: v.title,
    icon: v.icon,
    imagePath: v.imagePath,
    imageUrl: v.imagePath ? await signRead(v.imagePath) : null,
    targetDate: v.targetDate ? fromDbDate(v.targetDate) : null,
    sortOrder: v.sortOrder,
    archivedAt: v.archivedAt?.toISOString() ?? null,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

export async function listVisions(userId: string): Promise<VisionDto[]> {
  const rows = await prisma.vision.findMany({
    where: { userId, archivedAt: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  return Promise.all(rows.map(toVisionDto));
}

/** An uploaded image may be attached only if it's the owner's, exists, and really is an image. */
async function checkImage(userId: string, path: string): Promise<void> {
  if (!path.startsWith(`${userId}/vision/`) || path.includes("..")) {
    throw new AppError("VALIDATION_FAILED", "This image can't be used.", {
      fields: { imagePath: "This image can't be used." },
    });
  }
  const type = await inspectImage(path);
  if (type === null) {
    throw new AppError("VALIDATION_FAILED", "The image didn't finish uploading. Try again.", {
      fields: { imagePath: "The image didn't finish uploading. Try again." },
    });
  }
  if (type === "other") {
    await removeObjects([path]);
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP image.");
  }
  if (type === "too_large") {
    await removeObjects([path]);
    throw new AppError("PAYLOAD_TOO_LARGE", "Use an image of 5 MB or less.");
  }
}

export async function createVision(userId: string, input: VisionCreateInput): Promise<VisionDto> {
  if (input.imagePath) await checkImage(userId, input.imagePath);
  const last = await prisma.vision.aggregate({ where: { userId }, _max: { sortOrder: true } });
  const vision = await prisma.vision.create({
    data: {
      userId,
      title: input.title,
      icon: input.icon ?? null,
      imagePath: input.imagePath ?? null,
      targetDate: input.targetDate ? toDbDate(input.targetDate) : null,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
    },
  });
  return toVisionDto(vision);
}

export async function updateVision(
  userId: string,
  id: string,
  input: VisionUpdateInput,
): Promise<VisionDto> {
  const current = await prisma.vision.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", "This vision doesn't exist.");
  if (input.imagePath && input.imagePath !== current.imagePath) {
    await checkImage(userId, input.imagePath);
  }
  const { archived, targetDate, expectedUpdatedAt, ...rest } = input;
  const { count } = await prisma.vision.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      ...(targetDate === undefined ? {} : { targetDate: targetDate ? toDbDate(targetDate) : null }),
      ...(archived === undefined
        ? {}
        : { archivedAt: archived ? (current.archivedAt ?? new Date()) : null }),
    },
  });
  assertSaved(count, expectedUpdatedAt, "vision");
  const vision = await prisma.vision.findUniqueOrThrow({ where: { id } });
  if (current.imagePath && input.imagePath !== undefined && input.imagePath !== current.imagePath) {
    await removeObjects([current.imagePath]);
  }
  return toVisionDto(vision);
}

/** Deletes the vision and its image. */
export async function deleteVision(userId: string, id: string): Promise<null> {
  const current = await prisma.vision.findFirst({
    where: { id, userId },
    select: { imagePath: true },
  });
  if (!current) throw new AppError("NOT_FOUND", "This vision doesn't exist.");
  await prisma.vision.delete({ where: { id } });
  if (current.imagePath) await removeObjects([current.imagePath]);
  return null;
}

export async function reorderVisions(userId: string, ids: string[]): Promise<VisionDto[]> {
  const unique = [...new Set(ids)];
  const owned = await prisma.vision.count({ where: { userId, id: { in: unique } } });
  if (owned !== unique.length)
    throw new AppError("NOT_FOUND", "Some of these visions don't exist.");
  await prisma.$transaction(
    unique.map((visionId, i) =>
      prisma.vision.update({ where: { id: visionId }, data: { sortOrder: i } }),
    ),
  );
  return listVisions(userId);
}

// Uploads

/** A 60 s signed upload URL for a new vision image (API §7.4). */
export async function signVisionUpload(
  userId: string,
  input: UploadSignInput,
): Promise<{ uploadUrl: string; path: string; expiresAt: string }> {
  if (!(IMAGE_TYPES as readonly string[]).includes(input.contentType)) {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Use a JPEG, PNG or WebP image.");
  }
  if (input.sizeBytes > MAX_IMAGE_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", "Use an image of 5 MB or less.");
  }
  const path = `${userId}/vision/${randomUUID()}`;
  const signed = await signUpload(path);
  return { ...signed, path };
}
