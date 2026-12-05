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
      const response = data.Response || data;
      const message =
        response.message ||
        response.Message ||
        (response.Error && response.Error.Message) ||
        (data.error && data.error.message) ||
        data.error;
      const code =
        response.code || response.Code || (response.Error && response.Error.Code);
      if (message) return code ? `${code}: ${message}` : String(message);
    }
  }
  return error instanceof Error ? error.message : fallback;
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(value) {
  const data =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  return toHex(await crypto.subtle.digest("SHA-256", data));
}

async function hmacSha256(key, value, encoding) {
  const rawKey = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const data =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, data);
  return encoding === "hex" ? toHex(signature) : new Uint8Array(signature);
}

function getDate(timestamp) {
  const date = new Date(timestamp * 1000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function recognizeWithTencent(action, imageBase64, axios, config) {
  const secretId = config.secretId || "";
  const secretKey = config.secretKey || "";
  const region = config.region || "ap-beijing";

  if (!secretId || !secretKey) {
    throw new Error("Missing Tencent Cloud secretId or secretKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const host = "ocr.tencentcloudapi.com";
    const service = "ocr";
    const version = "2018-11-19";
    const timestamp = Math.floor(Date.now() / 1000);
    const date = getDate(timestamp);
    const payload = JSON.stringify({ ImageBase64: base64 });

    // Tencent Cloud API 3.0 signature (TC3-HMAC-SHA256)
    const signedHeaders = "content-type;host";
    const canonicalHeaders =
      `content-type:application/json; charset=utf-8\n` + `host:${host}\n`;
    const canonicalRequest = [
      "POST",
      "/",
      "",
      canonicalHeaders,
      signedHeaders,
      await sha256Hex(payload),
    ].join("\n");

    const credentialScope = `${date}/${service}/tc3_request`;
    const stringToSign = [
      "TC3-HMAC-SHA256",
      String(timestamp),
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = await hmacSha256(`TC3${secretKey}`, date);
    const kService = await hmacSha256(kDate, service);
    const kSigning = await hmacSha256(kService, "tc3_request");
    const signature = await hmacSha256(kSigning, stringToSign, "hex");

    const authorization =
      `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await axios.post(`https://${host}/`, payload, {
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json; charset=utf-8",
        "X-TC-Action": action,
        "X-TC-Timestamp": String(timestamp),
        "X-TC-Version": version,
        "X-TC-Region": region,
      },
    });

    if (res.data && res.data.Response && res.data.Response.Error) {
      throw new Error(
        `${res.data.Response.Error.Code}: ${
          res.data.Response.Error.Message || "Tencent OCR request failed"
        }`,
      );
    }

    const detections = Array.isArray(
      res.data && res.data.Response && res.data.Response.TextDetections,
    )
      ? res.data.Response.TextDetections
      : [];
    return detections
      .map((item) => String((item && item.DetectedText) || ""))
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    throw new Error(getOcrError(error, "Tencent OCR request failed"));
  }
}

async function getOcrText(imageBase64, axios, config) {
  return recognizeWithTencent(
    "GeneralAccurateOCR",
    imageBase64,
    axios,
    config || {},
  );
}

window.getOcrText = getOcrText;
