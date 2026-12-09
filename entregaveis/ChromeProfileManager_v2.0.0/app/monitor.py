"""Monitoramento de RAM, CPU, janelas do Chrome, detalhes por processo e alertas."""

try:
    import psutil
except ImportError:
    psutil = None

from .launcher import CHROME_NAMES


def _extract_profile_dir_from_cmdline(cmdline):
    if not cmdline:
        return "(padrao)"
    for i, arg in enumerate(cmdline):
        if arg.startswith("--profile-directory="):
            return arg.split("=", 1)[1].strip('"') or "Default"
        if arg == "--profile-directory" and i + 1 < len(cmdline):
            return cmdline[i + 1].strip('"') or "Default"
    return "(principal)"


def _extract_process_role(cmdline):
    if not cmdline:
        return "chrome"
    for arg in cmdline:
        if arg.startswith("--type="):
            return arg.split("=", 1)[1]
    return "navegador"


def chrome_process_details(launcher=None, limit=80):
    """Retorna consumo individual de RAM e CPU por processo Chrome ativo."""
    if psutil is None:
        return []

    managed_dirs = set()
    if launcher is not None and getattr(launcher, "launched", None):
        managed_dirs = {k.lower() for k in launcher.launched.keys()}

    details = []
    for proc in psutil.process_iter(["pid", "name", "cmdline", "memory_info", "cpu_percent"]):
        try:
            pname = (proc.info.get("name") or "").lower()
            if pname not in CHROME_NAMES:
                continue
            cmd = proc.info.get("cmdline") or []
            profile_dir = _extract_profile_dir_from_cmdline(cmd)
            mem = proc.info.get("memory_info")
            rss_mb = round((mem.rss / (1024 * 1024)), 1) if mem else 0.0
            cpu = round(float(proc.info.get("cpu_percent") or 0.0), 1)
            details.append(
                {
                    "pid": proc.info.get("pid"),
                    "name": proc.info.get("name") or "chrome.exe",
                    "profile_dir": profile_dir,
                    "role": _extract_process_role(cmd),
                    "managed": profile_dir.lower() in managed_dirs,
                    "ram_mb": rss_mb,
                    "cpu_percent": cpu,
                }
            )
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue

    details.sort(key=lambda item: item["ram_mb"], reverse=True)
    return details[:limit]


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
