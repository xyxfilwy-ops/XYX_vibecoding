/**
 * 七牛云配置
 */
export const qiniuConfig = {
  accessKey: "Aig4NtQwcITvT0NW4rssgt0frK-Z58HDXlgA5Y4C",
  secretKey: "1Y1TzPteoBSvbpTpPwQk5svxVP028x9UKUWHXMoy",
  bucket: "xyxfilwy",
  domain: "http://t7yg9zd25.hd-bkt.clouddn.com",
  zone: "z0", // 华东
};

/**
 * 微信公众号API配置
 */
export const wechatConfig = {
  baseUrl: "https://wx.limyai.com/api/openapi",
  apiKey: "xhs_c1fb14b91ab2b6cd1140fad3eafbcba9",
  appId: "gh_90dfbf95633c",
};

/**
 * 云雾AI配置（图片生成）
 */
export const yunwuConfig = {
  baseUrl: "https://yunwu.ai",
  endpoint: "/v1beta/models/gemini-3-pro-image-preview:generateContent",
  apiKey: "sk-h4Sd6nWo8g6R0QAv274C8WW4SC14kiEmVRBzOnUJl3iB2IbF",
};

/**
 * 主题风格配置
 */
export const themeStyles = {
  professional: {
    name: "简约专业",
    primaryColor: "#1a73e8",
    bgColor: "#ffffff",
    textColor: "#333333",
    codeTheme: "github",
  },
  elegant: {
    name: "优雅文艺",
    primaryColor: "#2d5a27",
    bgColor: "#faf8f5",
    textColor: "#2c2c2c",
    codeTheme: "monokai",
  },
  vibrant: {
    name: "活力橙",
    primaryColor: "#ff6b35",
    bgColor: "#fff9f5",
    textColor: "#333333",
    codeTheme: "github",
  },
  dark: {
    name: "暗黑极客",
    primaryColor: "#61dafb",
    bgColor: "#1a1a2e",
    textColor: "#e0e0e0",
    codeTheme: "atom-one-dark",
  },
};

/**
 * 默认配置
 */
export const defaultConfig = {
  theme: "professional",
  maxImages: 3,
  articleLength: 3600,
  maxModifyRounds: 3,
  coverRatio: "2.35:1",
};
