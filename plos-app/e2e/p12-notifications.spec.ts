/**
 * 12.1–12.3 Settings → Notifications (PRD FR-NOT-01..05, DESIGN §8.27): reminders
 * per type and channel, quiet hours, and a device set up through the permission
 * prompt. The browser's permission and push service are mocked: the prompt
 * appears only after "Set up this device", and Allow registers the device.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Notifications", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("sets reminders and quiet hours, and sets up this device", async ({ authedPage: page }) => {
    await page.addInitScript(() => {
      const subscription = {
        toJSON: () => ({
          endpoint: "https://push.example.test/e2e-device",
          keys: { p256dh: "e2e-p256dh", auth: "e2e-auth" },
        }),
      };
      const registration = {
        pushManager: {
          getSubscription: async () => null,
          subscribe: async () => subscription,
        },
      };
      Object.defineProperty(window, "Notification", {
        value: { permission: "default", requestPermission: async () => "granted" },
        configurable: true,
      });
      Object.defineProperty(window, "PushManager", {
        value: function PushManager() {},
        configurable: true,
      });
      Object.defineProperty(navigator, "serviceWorker", {
        value: { register: async () => registration, ready: Promise.resolve(registration) },
        configurable: true,
      });
    });

    await page.goto("/settings");
    await page.getByRole("link", { name: "Notifications", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/notifications$/);
    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();

    // Reminders: defaults are push on, email off; turn email on for the morning brief.
    const morning = page.getByRole("group", { name: "Morning brief" });
    await expect(morning.getByLabel("Time")).toHaveValue("06:30");
    await expect(morning.getByRole("switch", { name: "Push" })).toBeChecked();
    await morning.getByRole("switch", { name: "Email" }).click();
    await morning.getByLabel("Time").fill("07:00");
    await page.getByRole("button", { name: "Save reminders" }).click();
    await expect(page.getByText("Reminders saved")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("group", { name: "Morning brief" }).getByRole("switch", { name: "Email" }),
    ).toBeChecked();
    await expect(page.getByRole("group", { name: "Morning brief" }).getByLabel("Time")).toHaveValue(
      "07:00",
    );

    // Quiet hours.
    const quiet = page.getByRole("region", { name: "Quiet hours" });
    await quiet.getByLabel("From").fill("23:00");
    await quiet.getByRole("button", { name: "Save quiet hours" }).click();
    await expect(page.getByText("Quiet hours saved")).toBeVisible();

    // Devices: nothing yet; the prompt explains first, then Allow registers this browser.
    const devices = page.getByRole("region", { name: "Devices" });
    await expect(devices.getByText(/No device gets push notifications yet/)).toBeVisible();
    await expect(devices.getByText(/^Allow notifications on this device/)).toBeHidden();
    await devices.getByRole("button", { name: "Set up this device" }).click();
    await expect(devices.getByText(/^Allow notifications on this device/)).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);

    await devices.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("This device will get reminders")).toBeVisible();
    const list = devices.getByRole("list", { name: "Push devices" });
    await expect(list.getByText(/· Chrome$/)).toBeVisible();
    await expect(list.getByText("Active")).toBeVisible();

    await list.getByRole("button", { name: /^Remove / }).click();
    await expect(page.getByText("Device removed")).toBeVisible();
    await expect(devices.getByText(/No device gets push notifications yet/)).toBeVisible();
  });
});
