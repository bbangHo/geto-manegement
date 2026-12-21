export const OPEN_UNLOCK_EVENT = "geto:open-unlock";

/** 어디서든 PIN 잠금 해제 모달을 열 때 사용 */
export function requestUnlock() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_UNLOCK_EVENT));
}
