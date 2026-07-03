from __future__ import annotations

"""
Host system + GPU metrics for the admin analytics view.

These are read live from the machine when requested (a snapshot, not a history):
    - system: CPU %, RAM used/total/%, this process's memory (RSS) via psutil
    - gpu: utilization % and memory used/total via the `nvidia-smi` command

Both functions degrade gracefully:
    - if psutil is not installed  -> {"available": false, "reason": ...}
    - if nvidia-smi is not present (no NVIDIA GPU / not on PATH) -> {"available": false, ...}
so the endpoint never crashes on a machine without a GPU.
"""

import shutil
import subprocess

try:
    import psutil
except ImportError:  # graceful: endpoint still works, just reports unavailable
    psutil = None  # type: ignore[assignment]


def get_system_metrics() -> dict:
    """CPU and memory usage for the host and this server process."""
    if psutil is None:
        return {"available": False, "reason": "psutil not installed"}

    virtual_memory = psutil.virtual_memory()
    process = psutil.Process()
    return {
        "available": True,
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_total_mb": round(virtual_memory.total / 1024 / 1024),
        "ram_used_mb": round(virtual_memory.used / 1024 / 1024),
        "ram_percent": virtual_memory.percent,
        "process_rss_mb": round(process.memory_info().rss / 1024 / 1024),
    }


def get_gpu_metrics() -> dict:
    """GPU utilization + memory via nvidia-smi, or available=False if not present."""
    executable = shutil.which("nvidia-smi")
    if executable is None:
        return {"available": False, "reason": "nvidia-smi not found"}

    try:
        completed = subprocess.run(
            [
                executable,
                "--query-gpu=name,utilization.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
    except Exception as exc:  # noqa: BLE001 - any failure -> report unavailable
        return {"available": False, "reason": str(exc)[:200]}

    if completed.returncode != 0:
        return {"available": False, "reason": (completed.stderr or "").strip()[:200]}

    gpus = []
    for line in completed.stdout.strip().splitlines():
        parts = [part.strip() for part in line.split(",")]
        if len(parts) >= 4:
            gpus.append(
                {
                    "name": parts[0],
                    "utilization_percent": _to_float(parts[1]),
                    "memory_used_mb": _to_float(parts[2]),
                    "memory_total_mb": _to_float(parts[3]),
                }
            )
    return {"available": True, "gpus": gpus}


def _to_float(value: str) -> float:
    try:
        return float(value)
    except ValueError:
        return 0.0
