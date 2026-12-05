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
        data.__type ||
        (data.error && data.error.message) ||
        data.error;
      const code = data.code || data.Code || data.__type;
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

async function getOcrText(imageBase64, axios, config) {
  const settings = config || {};
  const accessKeyId = settings.accessKeyId || "";
  const secretAccessKey = settings.secretAccessKey || "";
  const region = settings.region || "us-east-1";
  const sessionToken = settings.sessionToken || "";

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("Missing AWS accessKeyId or secretAccessKey");
  }

  try {
    const { base64 } = parseImageBase64(imageBase64);
    const host = `textract.${region}.amazonaws.com`;
    const path = "/";
    const service = "textract";
    const body = JSON.stringify({ Document: { Bytes: base64 } });

    // AWS Signature Version 4
    const now = new Date();
    const amzDate =
      now.toISOString().replace(/[:-]|\.\d{3}/g, "").slice(0, 15) + "Z";
    const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");

    const headerEntries = [
      ["content-type", "application/x-amz-json-1.1"],
      ["host", host],
      ["x-amz-date", amzDate],
      ["x-amz-target", "Textract.DetectDocumentText"],
    ];
    if (sessionToken) {
      headerEntries.push(["x-amz-security-token", sessionToken]);
    }
    headerEntries.sort((left, right) => left[0].localeCompare(right[0]));

    const canonicalHeaders = headerEntries
      .map(([key, value]) => `${key}:${value.trim()}\n`)
      .join("");
    const signedHeaders = headerEntries.map(([key]) => key).join(";");
    const payloadHash = await sha256Hex(body);

    const canonicalRequest = [
      "POST",
      path,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const algorithm = "AWS4-HMAC-SHA256";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      algorithm,
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = await hmacSha256(kDate, region);
    const kService = await hmacSha256(kRegion, service);
    const kSigning = await hmacSha256(kService, "aws4_request");
    const signature = await hmacSha256(kSigning, stringToSign, "hex");

    const authorization =
      `${algorithm} Credential=${accessKeyId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const headers = {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Date": amzDate,
      "X-Amz-Target": "Textract.DetectDocumentText",
      Authorization: authorization,
    };
    if (sessionToken) {
      headers["X-Amz-Security-Token"] = sessionToken;
    }

    const res = await axios.post(`https://${host}${path}`, body, { headers });

    if (res.data && res.data.__type) {
      throw new Error(res.data.message || res.data.__type);
    }

    const blocks = Array.isArray(res.data && res.data.Blocks)
      ? res.data.Blocks
      : [];
    return blocks
      .filter((block) => block && block.BlockType === "LINE")
      .map((block) => String((block && block.Text) || ""))
      .filter(Boolean)
      .join("\n");
  } catch (error) {
    throw new Error(getOcrError(error, "Amazon Textract request failed"));
  }
}

window.getOcrText = getOcrText;
