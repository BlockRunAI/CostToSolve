"""The pinned synthetic suite imports only scipy.special.zeta(alpha)."""

import math


def zeta(value: float) -> float:
    if value == 2.0:
        return math.pi * math.pi / 6.0
    if value <= 1.0:
        raise ValueError("Riemann zeta compatibility requires value > 1")
    return math.fsum(1.0 / (index ** value) for index in range(1, 1_000_001))
