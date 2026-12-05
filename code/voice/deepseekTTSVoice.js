const getAudioPath = async (text, speed, dirPath, config) => {
  const path = require("path");
  const fs = require("fs");
  let audioName = new Date().getTime() + ".wav";
  if (!fs.existsSync(path.join(dirPath, "tts"))) {
    fs.mkdirSync(path.join(dirPath, "tts"));
    fs.writeFileSync(
      path.join(dirPath, "tts", audioName),
      await getTTSAudio(text, config),
    );
    console.log("folder created successfully");
  } else {
    fs.writeFileSync(
      path.join(dirPath, "tts", audioName),
      await getTTSAudio(text, config),
    );
    console.log("folder already exists");
  }
  return path.join(dirPath, "tts", audioName);
};

const getTTSAudio = async (text, config) => {
  let apiKey = config.apiKey || "";
  if (!apiKey) {
    return Promise.reject("Missing API Key");
  }
  let voiceId = config.voiceId || "stella";
  let url = "https://api.deepseek.com/v1/tools/tts";
  // DeepSeek TTS 不支持语速参数，音频格式默认 wav
  let body = {
    text: text,
    voice_id: voiceId,
    format: "wav",
  };
  const axios = require("axios");
  return new Promise((resolve, reject) => {
    axios
      .post(url, body, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        responseType: "arraybuffer",
      })
      .then((response) => {
        resolve(Buffer.from(response.data));
      })
      .catch((error) => {
        console.log(error);
        reject("");
      });
  });
};

const getTTSVoice = async (config) => {
  const voices = [
    {
      voiceId: "stella",
      name: "海星 Stella",
      gender: "female",
      locale: "zh-CN",
    },
    {
      voiceId: "tide",
      name: "暗潮 Tide",
      gender: "male",
      locale: "zh-CN",
    },
  ];
  return voices.map((voice) => ({
    name: voice.voiceId,
    gender: voice.gender,
    locale: voice.locale,
    displayName: `DeepSeek TTS - ${voice.name} - ${
      voice.gender === "female" ? "Female" : "Male"
    }`,
    plugin: "deepseek-tts-voice-plugin",
    config: {
      ...config,
      voiceId: voice.voiceId,
    },
  }));
};

global.getAudioPath = getAudioPath;
global.getTTSVoice = getTTSVoice;
