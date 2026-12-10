/**
 * Atribusi global — blueprint §2.1 poin 8 & §9.3:
 * wajib di setiap layar data vulkanik. Komponen siap pakai; `diperbarui`
 * opsional (mis. data_as_of dari magmaClient) menambahkan "Diperbarui <ts>".
 */
export interface AttributionProps {
  /** Label pembaruan, mis. "Data Pukul 11:00 WIB". */
  diperbarui?: string
  className?: string
}

export default function Attribution({ diperbarui, className }: AttributionProps) {
  return (
    <p
      className={
        'border-t border-line bg-surface px-4 py-2 text-center font-mono text-caption text-muted ' +
        (className ?? '')
      }
    >
      Sumber: MAGMA Indonesia, PVMBG
      {diperbarui ? ` · Diperbarui ${diperbarui}` : ''} · Bukan kanal peringatan resmi PVMBG
    </p>
  )
}
