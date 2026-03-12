export interface LocalPlayerIdentity {
  playerId: string;
  displayName: string;
}

const STORAGE_KEY = 'board-kit-player';

function randomSegment(): string {
  return Math.random().toString(16).slice(2, 8);
}

export function loadOrCreatePlayer(preferredDisplayName?: string): LocalPlayerIdentity {
  if (typeof window === 'undefined') {
    return {
      playerId: `guest-${randomSegment()}`,
      displayName: preferredDisplayName?.trim() || `Guest-${randomSegment().slice(0, 4)}`
    };
  }

  const persisted = window.localStorage.getItem(STORAGE_KEY);
  if (persisted) {
    const parsed = JSON.parse(persisted) as LocalPlayerIdentity;
    if (preferredDisplayName?.trim()) {
      parsed.displayName = preferredDisplayName.trim();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
    return parsed;
  }

  const created: LocalPlayerIdentity = {
    playerId: `guest-${randomSegment()}`,
    displayName: preferredDisplayName?.trim() || `Guest-${randomSegment().slice(0, 4)}`
  };

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(created));
  return created;
}

export function persistDisplayName(displayName: string): LocalPlayerIdentity {
  const player = loadOrCreatePlayer(displayName);
  const updated = {
    ...player,
    displayName: displayName.trim() || player.displayName
  };

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }

  return updated;
}
