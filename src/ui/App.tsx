import React from 'react';
import { BookOpen } from 'lucide-react';
import { FormulaBlock, MathText } from './math/index.js';

export const App: React.FC = () => {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <section className="max-w-xl w-full rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">chalk-cast</h1>
            <p className="text-xs text-slate-400">
              Yerel Ders Asistanı — Aşama 1 İskelet Hazır
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          <MathText text="Ses kayıtları, tahta fotoğrafları ve PDF slaytları birleştirilerek $\int_a^b f'(x)\,dx = f(b) - f(a)$ gibi ifadeler sıfırdan anlatılır." />
        </p>

        <FormulaBlock latex="\nabla \cdot \mathbf{E} = \frac{\rho}{\varepsilon_0}" />
      </section>
    </main>
  );
};
