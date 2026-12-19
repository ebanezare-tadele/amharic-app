// Daily reminder, in the App Store build only. A website can't schedule a
// notification for later without a push server, so on the web every
// function here is a harmless no-op and the reminder choice is hidden.
import { Capacitor } from "@capacitor/core";

export const REMINDER_ID = 1;

export function isApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// "19:00" -> { hour: 19, minute: 0 }, or null for anything else.
export function parseTime(time) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || "");
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

// Replaces any earlier reminder with one at `time` every day, or just
// cancels it when time is null. Resolves true when that worked, false if
// this isn't the app or the person said no to notifications.
export async function setDailyReminder(time) {
  if (!isApp()) return false;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
  const at = parseTime(time);
  if (!at) return true;
  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== "granted") return false;
  await LocalNotifications.schedule({
    notifications: [
      {
        id: REMINDER_ID,
        title: "ፊደል",
        body: "A few minutes of fidel today keeps your streak going.",
        schedule: { on: at, allowWhileIdle: true },
      },
    ],
  });
  return true;
}
