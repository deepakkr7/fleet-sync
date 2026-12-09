# Flutter development rules

- Follow MVVM with Provider for state management and dependency injection, as requested by the project owner.
- Keep widgets in `lib/views`, screen state/actions in `lib/view_models`, immutable data in `lib/models`, repositories in `lib/data/repositories`, and transport/native integration in `lib/data/services`.
- Create dependencies and route-scoped ChangeNotifierProviders in `lib/app`. Views must not call network/native services or contain business workflows. View models must not depend on BuildContext or navigate.
- Decode API/plugin data at repository boundaries. Use typed models in presentation code.
- Dispose subscriptions, timers, and native operations with their owning scope; ignore late async completions after disposal.
- Preserve credential privacy, admin checks, and idempotent command retries.
- Follow the repository's plan/test/implement workflow: plan the change, write or update the failing test first, then implement the minimum to pass. Run Flutter analysis and relevant tests. Record implementation, verification, and unverified integrations in `docs/PROGRESS.md`; update `docs/MOBILE_ARCHITECTURE.md` when architecture changes.
