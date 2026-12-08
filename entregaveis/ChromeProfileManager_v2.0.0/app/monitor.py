"""Monitoramento de RAM, CPU, janelas do Chrome e alertas de memoria insuficiente."""

try:
    import psutil
except ImportError:
    psutil = None

from .launcher import CHROME_NAMES


def system_metrics(launcher=None, ram_alert_mb=4096, cpu_alert_percent=85):
    """Coleta metricas reais do sistema e dos processos do Chrome."""
    ram_total_mb = 0
    ram_available_mb = 0
    ram_percent = 0.0
    cpu_percent = 0.0
    chrome_ram_mb = 0.0
    chrome_cpu_percent = 0.0
    chrome_processes = 0

    if psutil is not None:
        vm = psutil.virtual_memory()
        ram_total_mb = int(vm.total / (1024 * 1024))
        ram_available_mb = int(vm.available / (1024 * 1024))
        ram_percent = round(float(vm.percent), 1)
        cpu_percent = round(float(psutil.cpu_percent(interval=0.05)), 1)

        for proc in psutil.process_iter(["name", "memory_info", "cpu_percent"]):
            try:
                pname = (proc.info.get("name") or "").lower()
                if pname not in CHROME_NAMES:
                    continue
                chrome_processes += 1
                mem = proc.info.get("memory_info")
                if mem:
                    chrome_ram_mb += mem.rss / (1024 * 1024)
                chrome_cpu_percent += float(proc.info.get("cpu_percent") or 0.0)
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

    windows = (
        launcher.window_counts()
        if launcher is not None
        else {"total": 0, "managed": 0, "external": 0}
    )

    low_ram_alert = bool(psutil is not None and ram_available_mb < int(ram_alert_mb))
    high_cpu_alert = bool(psutil is not None and cpu_percent > float(cpu_alert_percent))

    return {
        "psutil_available": psutil is not None,
        "ram_total_mb": ram_total_mb,
        "ram_available_mb": ram_available_mb,
        "ram_percent": ram_percent,
        "cpu_percent": cpu_percent,
        "chrome_ram_mb": round(chrome_ram_mb, 1),
        "chrome_cpu_percent": round(chrome_cpu_percent, 1),
        "chrome_processes": chrome_processes,
        "windows_total": windows["total"],
        "windows_managed": windows["managed"],
        "windows_external": windows["external"],
        "low_ram_alert": low_ram_alert,
        "high_cpu_alert": high_cpu_alert,
        "alert_message": (
            f"Memoria disponivel baixa ({ram_available_mb} MB < limite de {ram_alert_mb} MB)."
            if low_ram_alert
            else (
                f"Uso de CPU elevado ({cpu_percent}% > limite de {cpu_alert_percent}%)."
                if high_cpu_alert
                else "Sistema estavel."
            )
        ),
    }
