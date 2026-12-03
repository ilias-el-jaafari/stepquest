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
