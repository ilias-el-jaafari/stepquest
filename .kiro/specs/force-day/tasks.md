# Force daytime: Tasks

Part of the StepQuest specs; see [../README.md](../README.md). Requirements: [requirements.md](requirements.md), design: [design.md](design.md).

- [x] FD1. Force daytime toggle (recording aid, temporary)
  - [x] FD1.1 Spec: requirements FD1 to FD3, design with the hook list, tasks
  - [x] FD1.2 `render/forceDay.ts` store, `FORCE_DAY_STORAGE_KEY`; unit tests
    - _Requirements: FD2, FD3_
  - [x] FD1.3 `ForceDayBox` in the Bag tab, EN and ES strings; UI test
    - _Requirements: FD1_
  - [x] FD1.4 `MapView` clock override and `QuestScreen` phase; wiring test
    - _Requirements: FD3_
  - [ ] FD1.5 After the pitch video: delete the feature using the design's hook list
- [x] FD4. Hide the status line while recording
  - [x] FD4.1 Spec: requirement FD4, hook list entry
  - [x] FD4.2 `QuestScreen` skips the `hud-gps` row while the toggle is on; `QuestScreen.forceDay.test.tsx`
    - _Requirements: FD4_
- [x] FD5. Speed control while recording
  - [x] FD5.1 Spec: requirement FD5, hook list entry
  - [x] FD5.2 `useQuestRunner.setSimSpeed`, `QuestScreen` control (expanded panel only), App wiring, EN/ES; tests
    - _Requirements: FD5_

