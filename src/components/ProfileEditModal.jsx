import { useEffect, useRef, useState } from "react";
import { RotateCcw, Upload, X, Trash2, Check } from "lucide-react";
import {
  CARD_COLORS,
  PRESET_AVATARS,
  PROFILE_ICONS,
  getCardColorClasses,
  validateAvatarFile,
} from "@/lib/workspace-store";
import { cn } from "@/lib/utils";

function resizeImageToDataUrl(file, maxSize = 160) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL("image/webp", 0.86));
        } catch {
          resolve(canvas.toDataURL("image/png"));
        }
      };
      img.onerror = () => reject(new Error("Não foi possível carregar a imagem selecionada."));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Erro ao ler o arquivo de imagem."));
    reader.readAsDataURL(file);
  });
}

export default function ProfileEditModal({
  profile,
  sites,
  groups,
  memberGroupIds,
  onClose,
  onSave,
  onRestoreDefault,
}) {
  const fileRef = useRef(null);
  const [nickname, setNickname] = useState("");
  const [customIcon, setCustomIcon] = useState("");
  const [customImageDataUrl, setCustomImageDataUrl] = useState("");
  const [cardColor, setCardColor] = useState("");
  const [defaultSiteId, setDefaultSiteId] = useState("");
  const [isFavorite, setIsFavorite] = useState(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [imageError, setImageError] = useState("");

  useEffect(() => {
    if (!profile) return;
    setNickname(profile.nickname || "");
    setCustomIcon(profile.customIcon || "");
    setCustomImageDataUrl(profile.customImageDataUrl || "");
    setCardColor(profile.cardColor || "");
    setDefaultSiteId(profile.defaultSiteId || "");
    setIsFavorite(Boolean(profile.isFavorite));
    setSelectedGroupIds(memberGroupIds || []);
    setImageError("");
  }, [profile, memberGroupIds]);

  if (!profile) return null;

  const handleImagePick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImageError("");
    try {
      validateAvatarFile(file);
      const dataUrl = await resizeImageToDataUrl(file, 160);
      setCustomImageDataUrl(dataUrl);
    } catch (err) {
      setImageError(err?.message || "Formato de imagem inválido.");
    }
  };

  const toggleGroup = (groupId) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    onSave({
      directory: profile.directory,
      nickname: nickname.trim(),
      customIcon,
      customImageDataUrl,
      cardColor,
      defaultSiteId,
      isFavorite,
      groupIds: selectedGroupIds,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Personalizar ${profile.name || profile.directory}`}
    >
      <div className="scroll-thin max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#5EA0FF]">
              Personalizar cartão de perfil
            </p>
            <h2 className="mt-1 font-heading text-[18px] font-semibold text-foreground">
              {profile.name || profile.directory}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              Pasta: {profile.directory}
              {profile.account ? ` · ${profile.account}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Fechar janela"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Preview + Image Upload */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-muted/60 p-4">
            <div
              className={cn(
                "flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-secondary text-[24px] font-semibold text-foreground ring-2",
                getCardColorClasses(cardColor).ringClass,
                getCardColorClasses(cardColor).borderClass
              )}
            >
              {customImageDataUrl ? (
                <img
                  src={customImageDataUrl}
                  alt={nickname || profile.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>
                  {customIcon || (nickname || profile.name || profile.directory).charAt(0).toUpperCase()}
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-foreground">
                Imagem ou ícone do perfil
              </p>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                PNG, JPG, JPEG ou WEBP (máx. 5 MB). Salva apenas no app; a pasta do Chrome não é tocada.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleImagePick}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[#2F6FEB]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  Escolher imagem do computador
                </button>
                {customImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setCustomImageDataUrl("")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:text-[#FCA5A5]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remover imagem
                  </button>
                )}
              </div>
              {imageError && <p className="mt-1.5 text-[11.5px] text-[#FCA5A5]">{imageError}</p>}
            </div>
          </div>

          {/* Apelido e Favorito */}
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div>
              <label className="block text-[12px] font-medium text-foreground">
                Apelido exibido no cartão
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Ex: Conta Clientes, Tráfego Pago, Dev..."
                className="mt-1.5 w-full rounded-xl border border-border bg-[#090D12] px-3 py-2 text-[13px] text-foreground placeholder:text-[#5C7288] focus:border-[#2F6FEB] focus:outline-none"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setIsFavorite((v) => !v)}
                className={cn(
                  "inline-flex h-[38px] items-center gap-2 rounded-xl border px-3.5 text-[12.5px] font-medium transition-colors",
                  isFavorite
                    ? "border-[#D97706] bg-[#241A08] text-[#FCD34D]"
                    : "border-border bg-[#090D12] text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{isFavorite ? "★" : "☆"}</span>
                {isFavorite ? "Favorito" : "Marcar favorito"}
              </button>
            </div>
          </div>

          {/* Ícones e Avatares */}
          <div>
            <label className="block text-[12px] font-medium text-foreground">
              Ícones e avatares prontos
            </label>
            <div className="mt-2 grid grid-cols-6 gap-1.5 sm:grid-cols-10">
              {[...PROFILE_ICONS, ...PRESET_AVATARS].map((item, idx) => {
                const selected = customIcon === item.symbol;
                return (
                  <button
                    key={`${item.label}-${idx}`}
                    type="button"
                    title={item.label}
                    onClick={() => setCustomIcon(item.symbol)}
                    className={cn(
                      "flex h-9 items-center justify-center rounded-lg border text-[15px] transition-colors",
                      selected
                        ? "border-[#2F6FEB] bg-[#142336] text-foreground"
                        : "border-border bg-[#090D12] text-muted-foreground hover:border-[#2C4257]"
                    )}
                  >
                    {item.symbol || "Aa"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cor do cartão */}
          <div>
            <label className="block text-[12px] font-medium text-foreground">
              Cor de destaque do cartão
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {CARD_COLORS.map((c) => {
                const selected = cardColor === c.hex;
                return (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => setCardColor(c.hex)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition-colors",
                      selected
                        ? "border-[#2F6FEB] bg-[#142336] text-foreground"
                        : "border-border bg-[#090D12] text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span
                      className={cn("h-3 w-3 rounded-sm border border-white/20", c.bgClass)}
                    />
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Site padrão */}
          <div>
            <label className="block text-[12px] font-medium text-foreground">
              Site padrão deste perfil
            </label>
            <select
              value={defaultSiteId}
              onChange={(e) => setDefaultSiteId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-[#090D12] px-3 py-2 text-[13px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            >
              <option value="">Nenhum (usar sites selecionados no painel)</option>
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name} ({site.url})
                </option>
              ))}
            </select>
          </div>

          {/* Grupos */}
          {groups.length > 0 && (
            <div>
              <label className="block text-[12px] font-medium text-foreground">
                Grupos associados
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {groups.map((grp) => {
                  const active = selectedGroupIds.includes(grp.id);
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => toggleGroup(grp.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors",
                        active
                          ? "border-[#2F6FEB] bg-[#142336] text-[#DCE9F7]"
                          : "border-border bg-[#090D12] text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {active && <Check className="h-3 w-3 text-[#5EA0FF]" />}
                      <span>{grp.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => {
                onRestoreDefault(profile.directory);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:border-[#4A3A18] hover:text-[#FCD34D]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar aparência padrão
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border px-4 py-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#3D7CF7]"
              >
                Salvar personalização
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
