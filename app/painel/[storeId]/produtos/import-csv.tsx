'use client';

import { Upload } from 'lucide-react';
import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, SubmitButton } from '@/components/form-ui';
import { importProductsCsv } from './actions';

export function ImportCsvBox({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(importProductsCsv.bind(null, storeId), {});
  return (
    <details className="mb-5 rounded-2xl border border-line bg-surface">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-3.5 text-sm font-semibold sm:px-5">
        <span className="inline-flex items-center gap-2"><Upload className="size-4 shrink-0 text-brivon-blue" /> Importar produtos por CSV</span>
        <span className="text-xs font-normal text-muted">Cria ou atualiza produtos, variantes e stock pelo SKU</span>
      </summary>
      <div className="border-t border-line px-5 py-4">
        <ActionForm action={action} state={state} reset className="grid gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 max-sm:basis-full sm:min-w-64">
              <Field label="Ficheiro CSV (separado por ; ou ,)" name="file" type="file" accept=".csv,text/csv" required
                hint="Linhas com o mesmo slug ficam agrupadas como variantes do mesmo produto. SKUs existentes são atualizados." />
            </div>
            <SubmitButton variant="secondary">Importar CSV</SubmitButton>
          </div>
          <p className="text-xs text-muted">
            Precisa de um exemplo?{' '}
            <a href={`/painel/${storeId}/produtos/exportar?modelo=1`} className="font-semibold text-brivon-blue hover:underline">
              Descarregar modelo CSV
            </a>
          </p>
          <FormMessage state={state} />
        </ActionForm>
      </div>
    </details>
  );
}
