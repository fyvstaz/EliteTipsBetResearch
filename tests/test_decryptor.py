import pytest
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.padding import PKCS7
import base64

from decryptor import decrypt_aes_cbc


def encrypt(text: str) -> str:
    key = "1BBE0E5E-4DAE-4B83-BF9A-C4029077B0BE".encode("utf-8")[:16]
    padder = PKCS7(128).padder()
    padded = padder.update(text.encode("utf-8")) + padder.finalize()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(key)).encryptor()
    ciphertext = encryptor.update(padded) + encryptor.finalize()
    return base64.b64encode(ciphertext).decode("ascii")


def test_decrypt_valid():
    assert decrypt_aes_cbc(encrypt("Football")) == ("Football", True)


@pytest.mark.parametrize("value", ["not base64!", "", "%%%"])
def test_invalid_ciphertext(value):
    plain, success = decrypt_aes_cbc(value)
    assert success is False
    assert plain == value

