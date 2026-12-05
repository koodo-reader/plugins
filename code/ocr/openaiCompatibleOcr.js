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

function extractContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String(part.text || "");
        }
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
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
    throw new Error("Missing OpenAI compatible apiKey");
  }

  try {
    const baseUrl = (
      settings.baseUrl || "https://api.siliconflow.cn/v1"
    ).replace(/\/+$/, "");
    const model = settings.model || "Qwen/Qwen2.5-VL-72B-Instruct";
    const { dataUrl } = parseImageBase64(imageBase64);
    const prompt =
      settings.prompt ||
      "请识别图片中的所有文字，按原文顺序输出，不要添加任何解释。";

    const res = await axios.post(
      `${baseUrl}/chat/completions`,
      {
        model,
        stream: false,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: dataUrl } },
              { type: "text", text: prompt },
            ],
          },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
    );

    if (res.data && res.data.error) {
      throw new Error(
        res.data.error.message || "OpenAI compatible OCR request failed",
      );
    }

    return normalizeOcrText(
      extractContent(
        res.data &&
          res.data.choices &&
          res.data.choices[0] &&
          res.data.choices[0].message &&
          res.data.choices[0].message.content,
      ),
    );
  } catch (error) {
    throw new Error(
      getOcrError(error, "OpenAI compatible OCR request failed"),
    );
  }
}

window.getOcrText = getOcrText;
