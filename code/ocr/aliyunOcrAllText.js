function percentEncode(value) {
  return encodeURIComponent(String(value))
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~");
}

function buildQuery(params) {
  return Object.keys(params)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(params[key])}`)
    .join("&");
}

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

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function hmacSha1Base64(key, message) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  return arrayBufferToBase64(
    await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(message),
    ),
  );
}

function getTimestamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function getNonce() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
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
        data.Message ||
        data.message ||
        (data.error && data.error.message) ||
        data.error;
      const code = data.Code || data.code;
      if (message) return code ? `${code}: ${message}` : String(message);
    }
  }
  return error instanceof Error ? error.message : fallback;
}

async function recognizeWithAliyun(
  action,
  extraParams,
  imageBase64,
  axios,
  config,
) {
  const accessKeyId = config.accessKeyId || "";
  const accessKeySecret = config.accessKeySecret || "";

  if (!accessKeyId || !accessKeySecret) {
    throw new Error("Missing Alibaba Cloud accessKeyId or accessKeySecret");
  }

  try {
    const endpoint = (
      config.endpoint || "https://ocr-api.cn-hangzhou.aliyuncs.com/"
    ).replace(/\/?$/, "/");
    const { base64 } = parseImageBase64(imageBase64);

    const params = {
      Action: action,
      Version: "2021-07-07",
      Format: "JSON",
      AccessKeyId: accessKeyId,
      SignatureNonce: getNonce(),
      Timestamp: getTimestamp(),
      SignatureMethod: "HMAC-SHA1",
      SignatureVersion: "1.0",
      ...extraParams,
    };

    const canonicalizedQueryString = buildQuery(params);
    const stringToSign = `POST&${percentEncode("/")}&${percentEncode(
      canonicalizedQueryString,
    )}`;
    params.Signature = await hmacSha1Base64(
      `${accessKeySecret}&`,
      stringToSign,
    );

    const res = await axios.post(
      `${endpoint}?${buildQuery(params)}`,
      base64ToUint8Array(base64),
      { headers: { "Content-Type": "application/octet-stream" } },
    );

    if (res.data && res.data.Code) {
      throw new Error(
        `${res.data.Code}: ${
          res.data.Message || "Aliyun OCR request failed"
        }`,
      );
    }

    const data =
      res.data && typeof res.data.Data === "string"
        ? JSON.parse(res.data.Data)
        : res.data && res.data.Data;
    return normalizeOcrText(data && (data.content || data.Content));
  } catch (error) {
    throw new Error(getOcrError(error, "Aliyun OCR request failed"));
  }
}

async function getOcrText(imageBase64, axios, config) {
  const settings = config || {};
  return recognizeWithAliyun(
    "RecognizeAllText",
    { Type: String(settings.ocrType || "General") },
    imageBase64,
    axios,
    settings,
  );
}

window.getOcrText = getOcrText;
