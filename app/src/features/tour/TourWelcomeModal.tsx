import { Dialogo } from "../../components/Dialogo";
import { IconCompass, IconDoorExit } from "../../components/Icons";
import logo from "../../assets/logo.webp";

interface TourWelcomeModalProps {
  onIniciar: () => void;
  onDescartar: () => void;
}

export function TourWelcomeModal({
  onIniciar,
  onDescartar
}: TourWelcomeModalProps) {
  return (
    <Dialogo titulo="Bienvenida" onCerrar={onDescartar} className="ui-operativa fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/60 p-4 backdrop-blur-xs animate-in fade-in duration-300">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl border border-brand-border bg-brand-card p-5 sm:p-6 shadow-2xl text-center">
        <div className="flex justify-end -mt-2 -mr-2">
          <button
            onClick={onDescartar}
            className="rounded-full p-1.5 text-brand-ink/80 hover:bg-brand-sand hover:text-brand-ink transition-colors"
            aria-label="Cerrar bienvenida" title="Cerrar bienvenida"
          >
            <IconDoorExit className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-sand-light border border-brand-border/60 shadow-sm mb-3">
          <img src={logo} alt="Pensión Señora Myriam" className="h-12 w-12 object-contain" />
        </div>

        <span className="text-sm font-black uppercase tracking-wider text-brand-terracotta">
          Bienvenida a Paposo
        </span>
        <h2 className="font-display text-xl md:text-2xl font-black text-brand-ink mt-1">
          Pensión Señora Myriam
        </h2>

        <p className="text-sm text-brand-ink/80 mt-2 px-2 leading-relaxed">
          Diseñamos este sistema para que sea simple, rápido y funcione incluso sin Internet.
          <br className="hidden sm:inline" />
          ¿Quieres ver las <strong>guías rápidas de 3 pasos</strong> para aprender a usarlo?
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onIniciar}
            className="min-h-[48px] w-full py-3 px-4 rounded-xl bg-brand-terracotta-deep text-white text-base font-black shadow-md active:scale-98 transition-all flex items-center justify-center gap-2"
          >
            <IconCompass className="h-5 w-5 shrink-0" />
            <span>Sí, ver guías rápidas →</span>
          </button>

          <button
            type="button"
            onClick={onDescartar}
            className="min-h-[44px] w-full py-2.5 px-4 rounded-xl bg-brand-sand-light text-brand-ink/80 hover:text-brand-ink text-sm font-bold transition-colors"
          >
            Ahora no, gracias
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
