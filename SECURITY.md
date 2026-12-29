# Security Policy

## Supported Versions

- `1.0.x`: Actively supported with security updates.

## Cryptographic & Settlement Architecture

- **Ed25519 Sign-In With Solana (SIWS):** Every session is bound to a single-use server-issued nonce, exact origin (`veyoph.fun`), and Ed25519 signature verification over canonical SIWS messages. Session cookies are `HttpOnly`, `Secure`, `SameSite=Lax`, and paired with double-submit CSRF tokens.
- **AES-256-GCM Field Encryption:** Buyer budget ceilings, confidential RFQ requirements, supplier contact handles, and user SSH public keys are encrypted before persistence using authenticated AES-256-GCM with per-record context binding.
- **Zero-Knowledge Solvability Proofs:** Buyers on the Private Compute Desk prove liquidity floors using secp256k1 Pedersen commitments and bit-decomposition Schnorr OR-proofs without revealing exact budget ceilings to suppliers.
- **Non-Custodial Solana Settlement:** Direct SSH GPU rentals settle on Solana Mainnet (`chain_id = 101`) in `USDC`, native `SOL`, `NVDAx`, or `SPL` tokens, verified directly against finalized/confirmed Solana RPC transaction metadata and pre/post token balance deltas.
- **Ed25519 Compute Receipts (`VeyophComputeReceiptV1`):** Rental and procurement receipts are canonically hashed (`SHA-256`) and signed with Ed25519 for offline third-party verification at `https://veyoph.fun/verify` or `POST /api/v1/receipts/verify`.

## Reporting a Vulnerability

Please do not open public GitHub issues for sensitive security findings. Report vulnerabilities privately via direct message to [`@Veyoph`](https://x.com/Veyoph) or inspect `https://veyoph.fun/.well-known/security.txt` for current disclosure details.
