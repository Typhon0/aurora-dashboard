# Real cards inside room sections — design

**Date:** 2026-12-13
**Status:** awaiting approval
**Chosen approach:** A of the three sketched with the human partner (A: real cards in the section, taller sections; B: compact domain tiles; C: real cards only in the sheet).

## Intent and why

A room section must show the actual per-domain cards — the light card with its brightness and colour, the media card with its source, the climate card with its target — instead of the generic `RoomTile` that currently flattens every entity to icon + label + value. A was picked over B and C because the human partner wants the real cards *in the block*, and accepts that the pure 4×2 wall goes away to make room for them.

## Why today's block cannot hold them

Grid: 8 columns, `rowHeight: 170`, `margin: 20` → a 1×1 card is 222×170 px. A room section is `bigsquare` (2×2 = 465×360). After `p-5`, the ~46 px header and the `mt-4` gap, each of the four cells is about 206×**123** px: 47 px shorter than the size every card is drawn for. That is the whole reason this is a layout change and not a one-line substitution.

## The design

1. **Section size** — room sections become `tall` (2×3 = 465×550). With the same chrome, each of the four cells is about 206×**218** px, which fits the existing cards with room to spare.
2. **Content** — each visible entity renders the card for its domain; `RoomTile` stays as the fallback where no card exists (`person`, `water_heater`, unknown domains). Mapping, one table in one file:

   | domain | card | notes |
   |---|---|---|
   | `light` | `AuroraLightCard` | |
   | `switch` | `AuroraSwitchCard` | |
   | `climate` | `AuroraClimateCard` | |
   | `media_player` | `AuroraMediaPlayerCard` | |
   | `cover` | `AuroraCoverCard` | |
   | `fan` | `AuroraFanCard` | |
   | `vacuum` | `AuroraVacuumCard` | |
   | `lock` | `AuroraLockCard` | |
   | `scene` | `AuroraSceneCard` | |
   | `script` | `AuroraTriggerCard` | needs `domain="script"` + `target` |
   | `timer` | `AuroraTimerCard` | |
   | `number` | `AuroraNumberCard` | |
   | `select` | `AuroraSelectCard` | |
   | `sensor` | `AuroraSensorCard` | |
   | `binary_sensor` | `AuroraBinarySensorCard` | |
   | anything else | `RoomTile` | person, water_heater, unknown |

3. **Cap unchanged** — four cards per section (`maxVisibleTiles`), the rest behind the chevron. The room sheet renders the same mapping in its 2-column grid, where cells are about 250×300 px.
4. **Section chrome** — the frame keeps its header and 1px border but loses `bg-white/[0.03] backdrop-blur-xl` (`backdrop-blur-none` also neutralises the one `Card` adds). Four glass cards stacked inside a blurred frame is the one thing AGENTS.md §1 rules out on the RK3566; under `html[data-perf="on"]` `backdrop-filter` is off anyway, so the frame must not rely on it for contrast.
5. **Memoised cells** — a small `React.memo` wrapper per cell, so one entity updating does not re-render the three other cards in the section (AGENTS.md §4).
6. **Saved dashboards** — `normalizeCards` forces `area` cards to `size: "tall"`, and `normalizeLayout` raises their stored `h` to the `tall` minimum of 3, keeping the user's x/y/w. Idempotent, area cards only. Without this, every existing kiosk (including this one) would come up with 123 px cells and clipped cards.
7. **Builders** — room cards are emitted as `tall` by both `buildDashboardFromEntities` and `buildRoomWallDashboard`. Eight sections then tile 4 per row over two rows (~1120 px): one screen plus a 40 px scroll.

## Non-goals

- No nested card configuration (`CardConfig.children`) and no dragging cards into a section: that was the other reading of "cards in sections", and it is not this change.
- No compact per-domain variants (approach B).
- No new runtime dependency, no new animation, no new blur.

## Anti-goals — this would be a failure if

- any of the four cards clips or needs an internal scroll at ~206×218;
- a section stacks more than one blurred layer;
- a dashboard saved before the change comes up with 123 px cells after it.

## Files

- `src/lib/domainCards.tsx` (new) — the domain → card table, typed, with the `RoomTile` fallback decision.
- `src/components/aurora/AuroraAreaCard.tsx` — render through the table, memoised cells, frame without blur.
- `src/components/aurora/AuroraRoomSheet.tsx` — same table, larger cells.
- `src/lib/dashboardStorage.ts` — area cards and their layout items normalised to `tall`.
- `src/lib/dashboardBuilder.ts` — room cards emitted as `tall`.
- Tests: `room-card.test.tsx`, `room-card-tiles.test.tsx` reworked around the new content, `dashboardBuilder.test.ts`, `dashboardStorage.test.ts`.

## Verification

- `npm run typecheck && npm run check && npm run test`.
- `npm run build`, then restart `npm run preview` as AGENTS.md now requires.
- At 1920×1080: one room with a light, a climate and a media player shows all three cards unclipped; a room with only sensors shows sensor cards; a person falls back to the tile; the sheet shows every entity of the room.
- Confirm with DevTools that a section has no `backdrop-filter` of its own and that `html[data-perf="on"]` changes nothing visually.

## Calls I made

- Every domain that has a card gets one, including read-only `sensor` and `binary_sensor`; the tiles stop being the room vocabulary and become the fallback only.
- Four cards per section rather than two, to keep the wall dense.
- Silent one-way normalisation of saved area cards to `tall`, rather than leaving existing layouts broken or asking every user to rebuild.
- `person` keeps `RoomTile`: `AuroraFamilyCard` is built for several people and has no single-person shape.
