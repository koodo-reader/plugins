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
  const accessToken = settings.accessToken || "";
  const projectId = settings.projectId || "";
  const location = settings.location || "us";
  const processorId = settings.processorId || "";

  if (!accessToken || !projectId || !processorId) {
    throw new Error(
      "Missing Google Document AI accessToken, projectId or processorId",
    );
  }

  try {
    const { base64, mimeType } = parseImageBase64(imageBase64);
    const endpoint = (
      settings.endpoint || `https://${location}-documentai.googleapis.com`
    ).replace(/\/+$/, "");
    const url =
      `${endpoint}/v1/projects/${encodeURIComponent(String(projectId))}` +
      `/locations/${encodeURIComponent(String(location))}` +
      `/processors/${encodeURIComponent(String(processorId))}:process`;

    const res = await axios.post(
      url,
      {
        rawDocument: {
          content: base64,
          mimeType,
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (res.data && res.data.error) {
      throw new Error(
        res.data.error.message || "Google Document AI request failed",
      );
    }

    return normalizeOcrText(res.data && res.data.document && res.data.document.text);
  } catch (error) {
    throw new Error(getOcrError(error, "Google Document AI request failed"));
  }
}

window.getOcrText = getOcrText;
