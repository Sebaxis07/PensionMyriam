// Evita abrir una ventana de consola extra en Windows en modo release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    pension_myriam_desktop_corporativo_lib::run()
}
