import base64
from typing import Tuple

from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.padding import PKCS7


AES_KEY_UUID = "1BBE0E5E-4DAE-4B83-BF9A-C4029077B0BE"


def decrypt_aes_cbc(value: object, key_uuid: str = AES_KEY_UUID) -> Tuple[str, bool]:
    """Decrypt an APK-style Base64 AES/CBC/PKCS5 value."""
    if not isinstance(value, str) or not value:
        return ("" if value is None else str(value), False)
    try:
        raw = base64.b64decode(value, validate=True)
        key = key_uuid.encode("utf-8")[:16]
        if len(raw) == 0 or len(raw) % 16 != 0:
            return (str(value), False)
        decryptor = Cipher(algorithms.AES(key), modes.CBC(key)).decryptor()
        padded = decryptor.update(raw) + decryptor.finalize()
        unpadder = PKCS7(128).unpadder()
        plaintext = unpadder.update(padded) + unpadder.finalize()
        return (plaintext.decode("utf-8"), True)
    except Exception:
        return (str(value), False)


