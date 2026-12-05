# security  (category security unless noted. Existing: password-generator secret-key-generator encrypt-text decrypt-text hash-generator file-checksum(files))
Passphrase Generator | multi-word (write a 1000+ word list yourself: simple common English words, not copied from EFF/diceware) with entropy estimate
Random String Generator | any character set [+developer]
EXIF Viewer | what a photo reveals: camera, GPS, time (write a JPEG EXIF/TIFF reader) [+images]
EXIF Remover | remove EXIF/GPS from JPEG without re-encoding (strip APP1) [+images]
Text Redactor | black out emails, phone numbers, cards (Luhn), names by list [+text]
Token Inspector | JWT claims and expiry check [+developer]
Random Hex Generator
Random Base64 / Key Generator | hex, Base64, Base64URL
PIN Generator
Encrypt File | AES-256-GCM with PBKDF2 (>=210k iterations); output .enc with a documented header [+files]
Decrypt File | opens Encrypt File output [+files]
2FA Code Generator (TOTP) | codes from a base32 secret or otpauth:// link (RFC 6238 test vectors); one-shot with "now" option
Key Pair Generator | Ed25519, RSA, ECDSA keys as PEM and JWK (Web Crypto) [+developer]
SSH Key Generator | id_ed25519 OpenSSH format (write the OpenSSH private key serialisation) [+developer]
RSA Key Generator | 2048-4096 bit PEM [+developer]
Notes: never log secrets; no key leaves the page; state "random" tools use crypto.getRandomValues. Test crypto round-trips and RFC vectors.
