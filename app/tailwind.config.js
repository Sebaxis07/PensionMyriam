/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // codificación por color de RNF-04, un solo lugar de verdad.
        // Regla de negocio fija (CLAUDE.md): NO se reemplaza por la
        // paleta de marca de Guiaestilos/, aunque choque con ella.
        estado: {
          disponible: "#16a34a",   // verde
          ocupada: "#eab308",      // amarillo
          en_aseo: "#dc2626",      // rojo
          en_mantencion: "#6b7280" // gris
        },
        // Paleta oficial de marca (Guía de estilos Paposo — Diseño x Informática):
        //   Mar de la orilla:  #2384D9 (decorativo/bordes) | #1665B5 (AA 5.89 vs blanco) | #0F4C8A (profundo 8.67)
        //   Arena costera:     #FDA909 (solo con texto #161616, AAA 9.35) | #8F5B00 (texto sobre claro, AA 5.73)
        //   Ventana de la casa:#D92534 (acento puntual / alertas, AA 4.92 vs blanco)
        //   Texto principal:   #161616 (AAA 18.10 vs blanco)
        // Usar solo para chrome de la app (headers, botones, fondos, nav),
        // nunca para reemplazar los 4 colores fijos de estado de una habitación.
        brand: {
          mar: "#2384D9",
          "mar-aa": "#1665B5",
          "mar-deep": "#0F4C8A",
          arena: "#FDA909",
          "arena-text": "#8F5B00",
          ventana: "#D92534",
          sand: "#F4EFE2",
          "sand-deep": "#E8DFCA",
          // Alias de compatibilidad hacia la nueva paleta Mar (mantiene las
          // 72 pantallas migradas de forma coherente y con contraste WCAG AA).
          terracotta: "#1665B5",
          "terracotta-deep": "#0F4C8A",
          cactus: "#16a34a",
          ink: "#161616",
          card: "#FFFDF8",
          border: "#DED4BC",
          muted: "#5C564A"
        }
      },
      fontFamily: {
        // Grand Hotel (offline vía @fontsource/grand-hotel) reservada solo
        // para el nombre de marca; Georgia para títulos de sección; DM Sans
        // para cuerpo, botones, tablas y cifras en celular.
        brand: ['"Grand Hotel"', "Georgia", "cursive"],
        display: ["Georgia", "serif"],
        sans: ['"DM Sans"', "system-ui", "sans-serif"]
      },
      boxShadow: {
        brand: "0 12px 28px -16px rgba(15, 76, 138, 0.35)",
        card: "0 4px 14px -2px rgba(22, 22, 22, 0.06)",
        "card-hover": "0 8px 24px -4px rgba(22, 22, 22, 0.1)"
      }
    }
  },
  plugins: []
};
