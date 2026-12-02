# Security Specification — Budai Coast Cloud Saves

## Data Invariants
1. Save slots live strictly under `/users/{userId}/saves/{saveId}` where `saveId` is constrained to `autosave`, `slot_1`, or `slot_2` and `userId` matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
2. Every read, list, create, update, and delete requires a signed-in user with `request.auth.token.email_verified == true` and `request.auth.uid == userId`.
3. `ownerId` and `slotId` must equal `{userId}` and `{saveId}` on creation and are strictly immutable on update.
4. `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
5. No PII (`email`, `phone`, `address`) is stored in `SaveSlot`.
6. All bounded arrays inside `saveData` are capped (`collectedPackages <= 30`, `collectedSalvages <= 20`, `clearedSpeedTraps <= 20`, `vehicles <= 12`).

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated write (`request.auth == null`) to `/users/u1/saves/autosave`.
2. Unverified email write (`email_verified == false`) to `/users/u1/saves/autosave`.
3. Cross-user read or write (`auth.uid == 'u2'` targeting `/users/u1/saves/autosave`).
4. Cross-user query (`list` on `/users/u1/saves` when `auth.uid == 'u2'`).
5. Identity spoofing (`ownerId: 'victimUid'` inside payload while `auth.uid == 'u1'`).
6. Invalid slot ID poisoning (`/users/u1/saves/admin_override` or 1.5KB ID string).
7. Shadow field injection (`isAdmin: true` or `extraField: 123` added to `SaveSlot`).
8. Ghost field inside `saveData` map (`saveData.godMode: true`).
9. Client timestamp forgery (`updatedAt` set to a custom client Date instead of `request.time`).
10. Immutable `createdAt` tampering during update.
11. Resource exhaustion via oversized `district` (`> 64` chars) or `slotLabel` (`> 40` chars) or oversized `collectedPackages` array (`> 30`).
12. Negative cash (`cash: -500`) or out-of-range story chapter (`storyChapter: 99`).
