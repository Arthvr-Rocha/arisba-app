import { describe, expect, it } from "vitest";
import { RECEIPT_MAX_BYTES } from "@/domain/receipts";
import { FILE_MESSAGES, chooseOutput, computeTargetDimensions, fileFailureMessage, looksLikeHeic } from "./image-compression";

describe("computeTargetDimensions", () => {
  it("reduz o maior lado para 1600 px mantendo a proporção", () => {
    expect(computeTargetDimensions(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(computeTargetDimensions(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(computeTargetDimensions(4032, 1908)).toEqual({ width: 1600, height: 757 });
  });

  it("nunca amplia imagens menores", () => {
    expect(computeTargetDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(computeTargetDimensions(1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it("dimensões inválidas", () => {
    expect(computeTargetDimensions(0, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe("chooseOutput", () => {
  it("usa o comprimido quando ficou menor", () => {
    expect(chooseOutput({ mimeType: "image/jpeg", sizeBytes: 4_000_000 }, { sizeBytes: 400_000 })).toBe("compressed");
  });

  it("mantém o original válido quando já era menor que o comprimido", () => {
    expect(chooseOutput({ mimeType: "image/png", sizeBytes: 50_000 }, { sizeBytes: 90_000 })).toBe("original");
  });

  it("original acima de 10 MB só passa se o comprimido couber", () => {
    expect(chooseOutput({ mimeType: "image/jpeg", sizeBytes: RECEIPT_MAX_BYTES + 1 }, { sizeBytes: 900_000 })).toBe("compressed");
    expect(chooseOutput({ mimeType: "image/jpeg", sizeBytes: RECEIPT_MAX_BYTES + 1 }, null)).toBe("none");
  });

  it("falha ao comprimir mantém o original se ele for válido", () => {
    expect(chooseOutput({ mimeType: "image/webp", sizeBytes: 200_000 }, null)).toBe("original");
  });
});

describe("mensagens de arquivo", () => {
  it("detecta HEIC pelo tipo ou extensão", () => {
    expect(looksLikeHeic({ type: "image/heic" })).toBe(true);
    expect(looksLikeHeic({ type: "", name: "IMG_0001.HEIC" })).toBe(true);
    expect(looksLikeHeic({ type: "image/jpeg", name: "foto.jpg" })).toBe(false);
  });

  it("explica o problema em pt-BR", () => {
    expect(fileFailureMessage({ type: "image/heic", name: "a.heic", size: 10 })).toBe(FILE_MESSAGES.heic);
    expect(fileFailureMessage({ type: "text/plain", size: 10 })).toBe(FILE_MESSAGES.unsupported);
    expect(fileFailureMessage({ type: "application/pdf", size: 0 })).toBe(FILE_MESSAGES.empty);
    expect(fileFailureMessage({ type: "application/pdf", size: RECEIPT_MAX_BYTES + 1 })).toBe(FILE_MESSAGES.tooLarge);
    expect(fileFailureMessage({ type: "application/pdf", size: 1000 })).toBeNull();
  });
});
