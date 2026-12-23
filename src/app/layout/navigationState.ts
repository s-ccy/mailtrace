/** Tracks whether an in-app navigation has happened, so focus moves to the new page heading
 * only after navigation (not on the initial page load, where it would surprise users). */
let navigated = false

export function markNavigated(): void {
  navigated = true
}

export function hasNavigated(): boolean {
  return navigated
}

export function resetNavigationState(): void {
  navigated = false
}
