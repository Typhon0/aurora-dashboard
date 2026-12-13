# Implementation Progress — Aurora Card Transfer & Live HA Bindings

Approved Plan: `/home/dev/.gemini/antigravity/brain/b7f7c069-45a4-4a9b-ac10-78b61b735dba/implementation_plan.md`

## Architecture Decisions (Approved)
- Camera streaming (`AuroraCameraCard`): Native WebRTC (`camera/webrtc/get_client_config` + `camera/webrtc/offer`) + `<video>` native HLS + MJPEG/poster fallback via `useCamera`. No `hls.js` dep added.
- Sensor tile mini-sparkline: In-memory rolling points from live `useEntity` updates when closed; full `useHistory(..., { disable: !isOpen, forceNumeric: true })` lazy on modal open (RK3566 17.5ms budget).
- `useWeather` & `useLogs` safety: Wrap throw-capable hooks in lightweight local `ErrorBoundary`; mount `useLogs` components strictly inside open modals/tabs (`useLogs` has no `disable` flag).
- Composite cards:
  - `AuroraAlarmCard`: explicit `relatedEntityIds` (fallback security `device_class` discovery when details open) + `useLogs`.
  - `AuroraGarbageCollectionCard`: support both `calendar.*` (`calendar.getEvents`) and `sensor.*` attributes; unconfigured empty prompt otherwise.
  - `AuroraVacuumCard`: attributes + `useLogs`, hide virtual map/rooms UI unless real room/map attributes/entities exist.
  - `AuroraCarCard`: configurable `relatedEntityIds` / entity map via `useEntity` & `useService`.
- Header widgets in `Dashboard.tsx`: Wire header weather pill + modal to `useWeather`; hide/replace static fake commute & meeting pills with live optional entities (`calendar.*`).

## Steps
- [x] Step 1: Extend `HassConnectFake.tsx` & `mockHass.tsx` (`subscribeMessage`, `sendMessagePromise`, `callService` with `returnResponse`)
- [x] Step 2: Unify `useEntitiesByDomain`, `cardRegistry.ts`, `registry.ts`, `index.ts`, `AddCardDialog.tsx`, `Dashboard.tsx`
- [x] Step 3: Live Weather, Camera (`AuroraCameraPlayer`), and Calendar
- [x] Step 4: Live Recorder History (`useHistory`) & Logbook (`useLogs`) on Sensor, BinarySensor, Gauge, Number, Select
- [x] Step 5: Domain Cards (`AuroraAlarmCard`, `AuroraGarbageCollectionCard`, `AuroraVacuumCard`, `AuroraCarCard`) + Demo cleanup
- [x] Step 6: Unit/Integration Tests (`vitest`) & Final Verification (`typecheck`, `check`, `test`, `build`)

## Verification (automated, local)
- `pnpm typecheck` — clean
- `pnpm check` — 0 errors (79 pre-existing warnings)
- `pnpm test` — 57 tests across 5 files (`src/test/card-registry.test.tsx`, `src/test/live-hass-contracts.test.tsx`, plus dial/overshoot/aurora-upgrade)
- `pnpm build` — production bundle builds

Covered by the new suites: every `CardType` is selectable in `AddCardDialog` and rendered by `MemoizedGridCard`; weather forecast streaming + `ErrorBoundary` containment; `calendar.getEvents` with `returnResponse` and the empty state; camera poster fallback with lazy logbook; and no `history/stream` / `logbook/event_stream` subscription while inspector cards stay closed.

## Known remaining work
- `AuroraCarView.tsx` (full-page 3D vehicle view opened from the "Car" sidebar room) still runs on local `carData` state with a simulated lock toggle. `AuroraCarCard` is entity-backed; the full-page view was left out of scope by open question Q3 in the approved plan.
- `AuroraEnergyView` / `EnergyKPICards.tsx` still shows fixed values (`450 W`) and `EnergyDataConfigModal.tsx` uses a mock sensor catalog (`AVAILABLE_SENSORS`). Also out of scope per Q3.
- `DemoDashboard.tsx` intentionally keeps its static showcase pills (`28°C`, `12 min to Work`, `14:00 Meeting`); the real `Dashboard.tsx` header reads `DashboardHeaderStatus.tsx` from live entities.
- Manual checks from the plan's Verification §3 (real Home Assistant instance, RK3566 tablet, `?perf=on` frame budget) have not been run.
