# Security Specification for Causeway Bay Division Equipment & Uniform Management System

## 1. Data Invariants
-   A **UserProfile** must be created for every authenticated user.
-   **Equipment** status can only be 'available', 'borrowed', or 'maintenance'.
-   **Borrow Records** must link to an existing `equipmentId` and `borrowerId`.
-   **Uniform Records** can only be created by Admins.
-   **Audit Logs** are immutable once created and can only be read by Admins.
-   **PII Sensitivity**: User emails and UIDs must be protected.

## 2. The "Dirty Dozen" Payloads (Red Team Tests)
1.  **Identity Spoofing**: User A attempts to update User B's profile.
2.  **Privilege Escalation**: User A attempts to update their own `role` to 'admin'.
3.  **Illegal Status Transition**: User A attempts to set equipment status to a non-existent status 'stolen'.
4.  **Shadow Field Injection**: User A adds a `hidden_admin: true` field to an equipment document.
5.  **Relational Orphan**: User A creates a Borrow Record for a non-existent `equipmentId`.
6.  **Admin Bypass**: User A attempts to delete an equipment item without admin role.
7.  **Uniform Stock Tampering**: User A attempts to decrement `uniform_inventory` stock.
8.  **Audit Log Erasure**: User A attempts to delete an audit log they created.
9.  **Timestamp Spoofing**: User A specifies a `lastUpdated` time in the past instead of `request.time`.
10. **Bulk User Scraping**: Unauthenticated user attempts to list all users.
11. **ID Poisoning**: User A attempts to create a document with an extremely large ID string (1MB).
12. **Record Alteration**: User B attempts to change the `borrowerId` of an existing Borrow Record.

## 3. Conflict Report & Mitigation Plan

| Collection | Threat | Mitigation |
| :--- | :--- | :--- |
| `users` | Role Squatting | `hasOnlyAllowedFields` in update + only admin can change `role` |
| `equipment` | Unauthorized Status Change | `affectedKeys().hasOnly(['status', ...])` for non-admins |
| `records` | History Tampering | `affectedKeys().hasOnly(['status', 'returnDate'])` for users |
| `audit_logs` | Log Tampering | `allow update, delete: if false` |
| `uniform_inventory` | Inventory Leak | `allow read: if isAuthenticated()` (OK) |
