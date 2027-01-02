import { ApiError } from "@/lib/query";

const LIMIT_MS = 5 * 60 * 1000;

/** PUTs a file to its signed Storage URL. XMLHttpRequest, because `fetch` reports no progress. */
export function putFile(
  url: string,
  file: Blob,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason as Error);
    const request = new XMLHttpRequest();
    const failed = () =>
      reject(
        new ApiError(
          request.status,
          "STORAGE_FAILED",
          "The upload didn't finish. Check your connection and try again.",
        ),
      );
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : failed());
    request.onerror = failed;
    request.ontimeout = failed;
    request.onabort = () => reject(signal.reason as Error);
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.open("PUT", url);
    request.timeout = LIMIT_MS;
    request.setRequestHeader("content-type", file.type);
    request.send(file);
  });
}
