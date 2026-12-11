# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Plaintext Credentials in Browser Storage | `src/types/eims.ts` & `src/utils/storage.ts` | 60 | Staff passwords were stored as plaintext `password` fields inside `localStorage` (`eims_users_v1`). | High | Fixed | Replaced `password` with salted 1,000-round SHA-256 `passwordHash` digests (`sha256$<salt>$<digest>`), added constant-time verification, and auto-migrated legacy plaintext records on load. |
| Staff Provisioning Stored Plaintext Passwords | `src/components/AdminConsole.tsx` | 182 | Creating a new staff account built a user record with a raw `password` string. | High | Fixed | Routed staff creation through `createStaffAccount` in `src/utils/eimsEngine.ts`, which validates inputs and hashes the password before persisting. |
| Server Error & MIME Exposure on OCR Route | `server.ts` | 47 | `/api/scan-id` echoed environment variable details on missing configuration, forwarded raw SDK errors on failure, and accepted arbitrary MIME strings or unvalidated base64 data. | Medium | Fixed | Added `ALLOWED_IMAGE_MIMES` allowlist, strict base64 regex + size cap validation, `Cache-Control: no-store`, security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`), and sanitized error responses. |
| Missing Handler-Level Role Guards | `src/App.tsx` | 61 | Admin and Invigilator state handlers relied solely on conditional UI rendering rather than checking the active user role before mutating state. | Medium | Fixed | Added explicit `currentUser?.role === 'ADMIN'` and `currentUser?.role === 'INVIGILATOR'` guards inside every state update handler. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` & `vite.config.ts` | `GEMINI_API_KEY` is read exclusively server-side via `process.env.GEMINI_API_KEY`; zero API keys, `VITE_` secrets, or `@google/genai` SDK imports exist in client source code or Vite build configuration. |
| Password Storage & Authentication | `src/utils/eimsEngine.ts` & `src/utils/storage.ts` | Passwords are salted with 16 cryptographic random bytes, stretched across 1,000 SHA-256 iterations, and verified using constant-time comparison; any legacy `password` key is stripped on read and write. |
| Role Isolation | `src/App.tsx` & `src/utils/eimsEngine.ts` | `resolveEffectiveRole` locks the Primary Admin email to `ADMIN`, enforces active-status checks for `INVIGILATOR` accounts, and blocks cross-role state mutations at handler boundaries. |
| Dependency Security | `bun.lock` | `bun audit` completed with 0 vulnerabilities across 293 audited packages. |

## PoC Verification

### Plaintext Password Exposure in Browser Storage

#### Summary
| Field | Value |
|---|---|
| Issue Type | Plaintext Credential Storage |
| Impact | High |
| Affected File | `src/utils/storage.ts:60` |
| Test Scenario | Legacy `eims_users_v1` JSON containing `"password": "legacyPassword99"` loaded via `loadUsers()` |

#### How It Was Fixed
User accounts now store only `passwordHash` using per-user random salts and stretched SHA-256 digests. On startup, `loadUsers()` and `saveUsers()` sanitize every record and strip any legacy `password` field before saving back to `localStorage`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Legacy user array containing `"password": "legacyPassword99"` is read from `eims_users_v1` in `loadUsers()` | Input enters `sanitizeStoredUser` at `src/utils/storage.ts:60` |
| 2 | `sanitizeStoredUser` detects `raw.password`, computes `hashPassword(raw.password)`, and constructs a clean `UserAccount` without a `password` property | `needsPersist` is flagged `true` |
| 3 | `loadUsers()` writes the sanitized array back to `eims_users_v1` and returns hashed records | **Handled Safely** — `"password"` and `"legacyPassword99"` no longer exist in `localStorage` |

#### Conclusion
**Fix Verified** - Neither newly created accounts nor migrated legacy accounts can leave plaintext passwords in browser storage.

---

### Server API Key & Unvalidated OCR Payload Handling

#### Summary
| Field | Value |
|---|---|
| Issue Type | Information Disclosure & Unvalidated File Payload |
| Impact | Medium |
| Affected File | `server.ts:47` |
| Test Scenario | POST `/api/scan-id` with `mimeType: "text/html"`, malformed base64 payload, or unconfigured server API key |

#### How It Was Fixed
`server.ts` enforces a strict `ALLOWED_IMAGE_MIMES` allowlist, validates base64 structure and size bounds, disables response caching, strips `X-Powered-By`, and returns generic non-technical error messages while keeping `GEMINI_API_KEY` isolated on the server.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `app.post('/api/scan-id')` at `server.ts:47` | `Cache-Control: no-store` header is applied |
| 2 | `getAiClient()` checks `process.env.GEMINI_API_KEY`; if absent, responds HTTP 503 with generic configuration message | Environment variable names and key values are never returned |
| 3 | `cleanBase64` fails `/^[A-Za-z0-9+/]+={0,2}$/` or length check at `server.ts:74`, or `mimeType` is not in `ALLOWED_IMAGE_MIMES` at `server.ts:82` | Invalid payloads receive HTTP 400; unrecognized MIME defaults safely to `image/jpeg` |
| 4 | Unexpected SDK errors enter `catch` at `server.ts:154` | **Handled Safely** — HTTP 500 returns a generic failure message without leaking SDK details |

#### Conclusion
**Fix Verified** - Server-side API keys and internal error details remain completely hidden from browser clients while untrusted image inputs are strictly validated.

---

### Handler-Level Role Boundary Enforcement

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Authorization Guard |
| Impact | Medium |
| Affected File | `src/App.tsx:61` |
| Test Scenario | Invoking `handleUpdateUsers` / `handleUpdateHallSettings` while signed in as `INVIGILATOR`, or `handleUpdateSession` while signed in as `ADMIN` |

#### How It Was Fixed
Each state mutation callback in `src/App.tsx` checks `currentUser?.role` before applying state updates or persisting changes to `localStorage`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Mutation handler (`handleUpdateUsers` or `handleUpdateSession`) is invoked at `src/App.tsx:61` | Enters role check |
| 2 | Handler evaluates `currentUser?.role !== 'ADMIN'` (or `'INVIGILATOR'`) | Role mismatch detected |
| 3 | Handler returns immediately before `setState` or `save*` storage calls | **Handled Safely** — unauthorized mutations have zero effect |

#### Conclusion
**Fix Verified** - Privileged administrative and invigilation actions are enforced at both the component routing boundary and the state mutation handlers.
