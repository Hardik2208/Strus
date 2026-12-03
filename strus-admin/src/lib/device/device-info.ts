export interface DeviceInformation {
  deviceIdentifier: string;
  deviceName: string;
  platform: string;
  browser: string;
  operatingSystem: string;
}

const DEVICE_ID_KEY = "strus_admin_device_id";

function createId(): string {
  return (
    Math.random().toString(36).substring(2) +
    Date.now().toString(36)
  );
}

function readOrCreateDeviceId(): string {
  if (typeof localStorage === "undefined") {
    return createId();
  }

  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);

    if (existing) {
      return existing;
    }

    const next = createId();
    localStorage.setItem(DEVICE_ID_KEY, next);

    return next;
  } catch {
    return createId();
  }
}

export function getDeviceInformation(): DeviceInformation {
  const deviceIdentifier = readOrCreateDeviceId();
  const userAgent =
    typeof navigator === "undefined" ? "" : navigator.userAgent;

  let browser = "Unknown";

  if (userAgent.includes("Firefox")) browser = "Firefox";
  else if (userAgent.includes("SamsungBrowser")) browser = "Samsung Browser";
  else if (userAgent.includes("Opera") || userAgent.includes("OPR")) browser = "Opera";
  else if (userAgent.includes("Trident")) browser = "Internet Explorer";
  else if (userAgent.includes("Edge")) browser = "Edge";
  else if (userAgent.includes("Chrome")) browser = "Chrome";
  else if (userAgent.includes("Safari")) browser = "Safari";

  let operatingSystem = "Unknown";
  let platform = "LINUX";

  if (userAgent.includes("Win")) {
    operatingSystem = "Windows";
    platform = "WINDOWS";
  } else if (/iPhone|iPad|iPod/.test(userAgent)) {
    operatingSystem = "iOS";
    platform = "IOS";
  } else if (userAgent.includes("Mac")) {
    operatingSystem = "macOS";
    platform = "MACOS";
  } else if (userAgent.includes("Android")) {
    operatingSystem = "Android";
    platform = "ANDROID";
  } else if (
    userAgent.includes("Linux") ||
    userAgent.includes("X11")
  ) {
    operatingSystem = "Linux";
    platform = "LINUX";
  }

  return {
    deviceIdentifier,
    deviceName: `${browser} on ${operatingSystem}`,
    platform,
    browser,
    operatingSystem,
  };
}
