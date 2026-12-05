function parseImageBase64(imageBase64) {
  const value = (imageBase64 || "").trim();
  const commaIndex = value.indexOf(",");
  if (
    value.startsWith("data:") &&
    commaIndex > 5 &&
    value.slice(0, commaIndex).includes(";base64")
  ) {
    const header = value.slice(5, commaIndex);
    const mimeType = header.split(";")[0] || "image/png";
    return {
      base64: value.slice(commaIndex + 1).trim(),
      mimeType,
      dataUrl: value,
    };
  }
  return {
    base64: value,
    mimeType: "image/png",
    dataUrl: `data:image/png;base64,${value}`,
  };
}

function normalizeOcrText(text) {
  if (typeof text !== "string") return "";
  return text.replace(/\r\n?/g, "\n").trim();
}

function getOcrError(error, fallback) {
  if (error && error.response) {
    const data = error.response.data;
    if (typeof data === "string") return data;
    if (data && typeof data === "object") {
      const message =
        data.message ||
        data.Message ||
        (data.error && data.error.message) ||
        data.error;
      const code = data.code || data.Code || data.errorCode;
      if (message) return code ? `${code}: ${message}` : String(message);
    }
  }
  return error instanceof Error ? error.message : fallback;
}

async function getOcrText(imageBase64, axios, config) {
  const settings = config || {};
  const apiKey = settings.apiKey || "helloworld";
  const language = settings.language || "auto";
  const ocrEngine = settings.ocrEngine || "2";

  try {
    const { dataUrl } = parseImageBase64(imageBase64);
    const endpoint = (
      settings.endpoint || "https://api.ocr.space/parse/image"
    ).replace(/\/+$/, "");

    const form = new FormData();
    form.append("base64Image", dataUrl);
    form.append("language", String(language));
    form.append("OCREngine", String(ocrEngine));
    form.append("isOverlayRequired", "false");

    const res = await axios.post(endpoint, form, {
      headers: { apikey: apiKey },
    });

    if (res.data && res.data.IsErroredOnProcessing) {
      const message = res.data.ErrorMessage;
      throw new Error(
        Array.isArray(message)
          ? message.join("; ")
          : message || "OCR.space request failed",
      );
    }

    const results = Array.isArray(res.data && res.data.ParsedResults)
      ? res.data.ParsedResults
      : [];
    return normalizeOcrText(
      results
        .map((result) => String((result && result.ParsedText) || ""))
        .filter(Boolean)
        .join("\n"),
    );
  } catch (error) {
    throw new Error(getOcrError(error, "OCR.space request failed"));
  }
}

window.getOcrText = getOcrText;
