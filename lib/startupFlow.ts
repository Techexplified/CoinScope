/**
 * In-memory cold-start gate for the Home route.
 * The flag resets when the JS runtime is recreated, so every fresh app launch
 * must pass through the Splash route before Home can render.
 */
let homeRouteAuthorized = false;

export function authorizeHomeRouteForSession(): void {
  homeRouteAuthorized = true;
}

export function isHomeRouteAuthorizedForSession(): boolean {
  return homeRouteAuthorized;
}
