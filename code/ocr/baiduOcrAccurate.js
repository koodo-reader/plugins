const tokenCache = new Map();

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

function getOcrError(error, fallback) {
  if (error && error.response) {
    const data = error.response.data;
    if (typeof data === "string") return data;
    if (data && typeof data === "object") {
      const message =
        data.message ||
        data.Message ||
        data.errorMsg ||
        (data.error && data.error.message) ||
        data.error;
      const code = data.code || data.Code || data.errorCode;
      if (message) return code ? `${code}: ${message}` : String(message);
    }
  }
  return error instanceof Error ? error.message : fallback;
}

async function getAccessToken(apiKey, secretKey, axios) {
  const cacheKey = `${apiKey}:${secretKey}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.token;
  }
  const res = await axios.post(
    "https://aip.baidubce.com/oauth/2.0/token",
    null,
    {
      params: {
        grant_type: "client_credentials",
        client_id: apiKey,
        client_secret: secretKey,
      },
    },
  );
  if (!res.data || !res.data.access_token) {
    throw new Error(
      (res.data && res.data.error_description) ||
        "Failed to get Baidu OCR access token",
    );
  }
  const expiresIn = Number(res.data.expires_in) || 2592000;
  tokenCache.set(cacheKey, {
    token: res.data.access_token,
    expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000,
  });
  return res.data.access_token;
}

async function recognizeWithBaidu(endpoint, imageBase64, axios, config) {
  const apiKey = config.apiKey || "";
  const secretKey = config.secretKey || "";
  if (!apiKey || !secretKey) {
    throw new Error("Missing Baidu OCR apiKey or secretKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const accessToken = await getAccessToken(apiKey, secretKey, axios);
    const body = new URLSearchParams();
    body.append("image", base64);
    if (config.language) {
      body.append("language_type", String(config.language));
    }

    const res = await axios.post(endpoint, body.toString(), {
      params: { access_token: accessToken },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });

    if (res.data && res.data.error_code) {
      throw new Error(
        `${res.data.error_code}: ${
          res.data.error_msg || "Baidu OCR request failed"
        }`,
      );
    }

    const results = Array.isArray(res.data && res.data.words_result)
      ? res.data.words_result
      : [];
    return results
      .map((item) => String((item && item.words) || ""))
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    throw new Error(getOcrError(error, "Baidu OCR request failed"));
  }
}

async function getOcrText(imageBase64, axios, config) {
  return recognizeWithBaidu(
    "https://aip.baidubce.com/rest/2.0/ocr/v1/accurate_basic",
    imageBase64,
    axios,
    config || {},
  );
}

window.getOcrText = getOcrText;
