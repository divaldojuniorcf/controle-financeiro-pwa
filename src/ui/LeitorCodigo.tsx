import { useEffect, useRef, useState } from "react";
import { hojeDoAparelho } from "../core/datas";
import { interpretarLeitura, type Leitura } from "../core/leitura";

/**
 * Câmera em tela cheia que lê o código de barras do boleto (ITF, 44 dígitos) ou o QR Code do Pix.
 * A biblioteca de leitura (ZXing) só é baixada quando a câmera abre. Fecha sozinha na primeira
 * leitura que confere (dígitos verificadores ok).
 */
export function LeitorCodigo({ aoLer, aoFechar }: { aoLer: (l: Leitura) => void; aoFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let parar: (() => void) | null = null;
    let encerrado = false;
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        if (encerrado || !video.current) return;
        const dicas = new Map<number, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.ITF, BarcodeFormat.QR_CODE]],
          [DecodeHintType.ALLOWED_LENGTHS, [44]],
          [DecodeHintType.TRY_HARDER, true],
        ]);
        const leitor = new BrowserMultiFormatReader(dicas, { delayBetweenScanAttempts: 120 });
        const controles = await leitor.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
          video.current,
          (resultado) => {
            if (!resultado || encerrado) return;
            const l = interpretarLeitura(resultado.getText(), hojeDoAparelho());
            if (!l) return; // leitura incompleta ou com dígito errado: continua tentando
            encerrado = true;
            controles.stop();
            navigator.vibrate?.(60);
            aoLer(l);
          },
        );
        parar = () => controles.stop();
        if (encerrado) parar();
        else setPronto(true);
      } catch (e) {
        const nome = (e as Error)?.name;
        setErro(nome === "NotAllowedError"
          ? "A câmera não foi liberada. Libere em Ajustes do iPhone ou cole o código no campo."
          : "Não foi possível abrir a câmera aqui. Cole o código no campo.");
      }
    })();
    return () => {
      encerrado = true;
      parar?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="leitor" role="dialog" aria-label="Ler código pela câmera">
      <video ref={video} className="leitor-video" playsInline muted />
      <div className="leitor-mira" aria-hidden="true" />
      <div className="leitor-topo">
        {erro ?? (pronto
          ? "Aponte para o código de barras do boleto ou para o QR Code do Pix. Aproxime até o código ocupar a faixa."
          : "Abrindo a câmera…")}
      </div>
      <div className="leitor-baixo">
        <button className="botao" onClick={aoFechar}>Cancelar</button>
      </div>
    </div>
  );
}
