function parseImageBase64(imageBase64) {
  const value = (imageBase64 || "").trim();
  const commaIndex = value.indexOf(",");
  if (
    value.startsWith("data:") &&
    commaIndex > 5 &&
    value.slice(0, commaIndex).includes(";base64")
  ) {
    const header = value.slice(5, commaIndex);
    return {
      base64: value.slice(commaIndex + 1).trim(),
      mimeType: header.split(";")[0] || "image/png",
    };
  }
  return { base64: value, mimeType: "image/png" };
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
  const apiKey = settings.apiKey || "";
  if (!apiKey) {
    throw new Error("Missing Google Cloud Vision apiKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const endpoint = (
      settings.endpoint || "https://vision.googleapis.com/v1/images:annotate"
    ).replace(/\/+$/, "");
    const featureType = settings.featureType || "TEXT_DETECTION";

    const res = await axios.post(
      `${endpoint}?key=${encodeURIComponent(apiKey)}`,
      {
        requests: [
          {
            image: { content: base64 },
            features: [{ type: featureType }],
          },
        ],
      },
    );

    const response = res.data && res.data.responses && res.data.responses[0];
    if (response && response.error) {
      throw new Error(
        response.error.message || "Google Vision request failed",
      );
    }

    const annotation =
      response &&
      (response.fullTextAnnotation ||
        (response.textAnnotations && response.textAnnotations[0]));
    return normalizeOcrText(annotation && (annotation.text || annotation.description));
  } catch (error) {
    throw new Error(getOcrError(error, "Google Cloud Vision request failed"));
  }
}

window.getOcrText = getOcrText;
