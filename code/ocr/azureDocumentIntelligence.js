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

function base64ToUint8Array(base64) {
  const binary = atob(base64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getOcrText(imageBase64, axios, config) {
  const settings = config || {};
  const endpoint = (settings.endpoint || "").replace(/\/+$/, "");
  const apiKey = settings.apiKey || "";
  const modelId = settings.modelId || "prebuilt-read";
  const apiVersion = settings.apiVersion || "2024-11-30";

  if (!endpoint || !apiKey) {
    throw new Error("Missing Azure Document Intelligence endpoint or apiKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const url =
      `${endpoint}/documentintelligence/documentModels/` +
      `${encodeURIComponent(modelId)}:analyze` +
      `?api-version=${encodeURIComponent(String(apiVersion))}`;

    const res = await axios.post(url, base64ToUint8Array(base64), {
      headers: {
        "Ocp-Apim-Subscription-Key": apiKey,
        "Content-Type": "application/octet-stream",
      },
    });

    if (res.data && res.data.analyzeResult && res.data.analyzeResult.content) {
      return normalizeOcrText(res.data.analyzeResult.content);
    }

    const headers = res.headers || {};
    const operationLocation =
      headers["operation-location"] || headers["Operation-Location"];
    if (!operationLocation) {
      throw new Error("Missing Azure operation location");
    }

    // 轮询间隔 1s，最多等待约 20s，避免超过插件调用超时
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await sleep(1000);
      const poll = await axios.get(operationLocation, {
        headers: {
          "Ocp-Apim-Subscription-Key": apiKey,
        },
      });
      const status = poll.data && poll.data.status;
      if (status === "succeeded") {
        return normalizeOcrText(poll.data.analyzeResult && poll.data.analyzeResult.content);
      }
      if (status === "failed") {
        throw new Error(
          (poll.data.error && poll.data.error.message) ||
            "Azure Document Intelligence analysis failed",
        );
      }
    }

    throw new Error("Azure Document Intelligence analysis timed out");
  } catch (error) {
    throw new Error(
      getOcrError(error, "Azure Document Intelligence request failed"),
    );
  }
}

window.getOcrText = getOcrText;
