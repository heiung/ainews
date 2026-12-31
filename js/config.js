export const DEFAULT_TOPICS = [
  {
    id: 'claude',
    category: 'ai',
    label: 'Claude / Anthropic',
    description: 'Claude Code, Anthropic, Boris Cherny, Alex Albert, Mike Krieger',
    queryHint:
      'Anthropic Claude latest news, Claude Code updates, Boris Cherny, Alex Albert, Mike Krieger, Amanda Askell, anthropic.com',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'codex',
    category: 'ai',
    label: 'OpenAI & Codex',
    description: 'Codex, ChatGPT, OpenAIDevs, Tibo, Greg Brockman, jason',
    queryHint:
      'OpenAI Codex CLI and Codex Cloud updates, OpenAIDevs, OpenAINewsroom, Thibault Sottiaux, Greg Brockman, openai.com',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'antigravity',
    category: 'ai',
    label: 'Google Antigravity & Gemini',
    description: 'Antigravity, Gemini API, Logan Kilpatrick, Oriol Vinyals, Jeff Dean',
    queryHint:
      'Google Antigravity AI IDE CLI updates, Gemini API, Logan Kilpatrick, Oriol Vinyals, Paige Bailey, Omar Sanseviero, Jeff Dean, blog.google, deepmind.google',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'banxian_tricks',
    category: 'ai',
    label: 'BanXian / AI Tools & Tricks',
    description: 'BanXian, Dan Shipper (Every), Afzal, Simon Willison & trick hay',
    queryHint:
      'BanXian zhuxufng154415 AI tools tricks, Dan Shipper every.to, Afzal afaa_him, Simon Willison simonwillison.net, viral AI coding agent workflows',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'ai_general',
    category: 'ai',
    label: 'AI & Công nghệ nổi bật',
    description: 'NVIDIA, DeepSeek, Cursor, TechCrunch, The Verge, Hacker News',
    queryHint:
      'Major AI and tech news: NVIDIA, DeepSeek, Cursor, xAI Grok, TechCrunch AI, The Verge AI, Ars Technica, The Decoder, Hacker News',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'chips_hardware',
    category: 'tech',
    label: 'Chip, Bán dẫn & Phần cứng',
    description: 'NVIDIA, TSMC, Apple Silicon, AMD, Intel, Qualcomm, AI data centers',
    queryHint:
      'Semiconductors, AI chips, NVIDIA GPU, TSMC foundry, Apple Silicon, AMD, Intel, Qualcomm, AI data centers, Tom\'s Hardware, Ars Technica, TechCrunch',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'robotics_space',
    category: 'tech',
    label: 'Robotics, Xe tự hành & Vũ trụ',
    description: 'Robot hình người (Optimus, Figure, Unitree), Waymo/FSD, Physical AI, SpaceX',
    queryHint:
      'Humanoid robotics Optimus Figure Unitree, Physical AI, autonomous vehicles Waymo Tesla FSD, SpaceX Starship satellites aerospace breakthroughs',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'science_biotech',
    category: 'tech',
    label: 'Khoa học, Y sinh & Năng lượng',
    description: 'Máy tính lượng tử, AI y sinh/AlphaFold/CRISPR, nhiệt hạch, pin thể rắn',
    queryHint:
      'Quantum computing breakthroughs, AI biotech AlphaFold CRISPR, nuclear fusion energy, solid-state batteries, new materials MIT Tech Review ScienceDaily Nature',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'devtools_oss',
    category: 'tech',
    label: 'Open-Source, GitHub & Phần mềm',
    description: 'Repo GitHub hot, hệ điều hành, trình duyệt, bảo mật & công cụ dev mới',
    queryHint:
      'GitHub trending open-source projects, Windows macOS Linux iOS Android updates, browsers, cybersecurity, developer tools Hacker News Simon Willison The Verge',
    defaultSelected: true,
    isCustom: false,
  },
  {
    id: 'vietnam_tech',
    category: 'tech',
    label: 'Công nghệ tại Việt Nam',
    description: 'FPT, Viettel, VNG, AI/bán dẫn, 5G, startup & công nghệ số Việt Nam',
    queryHint:
      'Tin tức công nghệ tại Việt Nam: AI Việt Nam, chip bán dẫn, trung tâm dữ liệu, 5G, Make in Viet Nam, FPT, Viettel, VNG, VNPT, CMC, VinAI, Zalo AI, startup công nghệ, chính sách công nghệ số (VnExpress Số Hóa, Dân Trí, Tuổi Trẻ, Tinh tế)',
    defaultSelected: true,
    isCustom: false,
  },
];

export const SCAN_DEPTHS = [
  {
    id: 'standard',
    label: 'Nhanh và gọn',
    desc: 'Đọc bài gốc và tóm tắt gọn mọi tin nổi bật (không giới hạn 4 tin)',
  },
  {
    id: 'deep',
    label: 'Quét rộng và sâu',
    desc: 'Quét đa nguồn, đọc toàn văn mọi bài báo, tổng hợp đầy đủ không cắt bớt',
  },
];

export const TIMEFRAMES = [
  { id: '24h', label: '24 giờ qua', shortLabel: '24h', pillLabel: '24h', days: 1 },
  { id: '3d', label: '3 ngày qua', shortLabel: '3 ngày', pillLabel: '3d', days: 3 },
  { id: '7d', label: '7 ngày qua', shortLabel: '7 ngày', pillLabel: '7d', days: 7 },
  { id: '14d', label: '14 ngày qua', shortLabel: '14 ngày', pillLabel: '14d', days: 14 },
  { id: '30d', label: '30 ngày qua', shortLabel: '30 ngày', pillLabel: '30d', days: 30 },
  { id: 'custom', label: 'Tùy chỉnh', shortLabel: 'Tùy chỉnh', pillLabel: 'Tùy chỉnh', days: null },
];

export const DEFAULT_HANDLES = [
  '@zhuxufng154415',
  '@danshipper',
  '@afaa_him',
  '@AnthropicAI',
  '@claudeai',
  '@bcherny',
  '@alexalbert__',
  '@mikeyk',
  '@AmandaAskell',
  '@OpenAI',
  '@OpenAIDevs',
  '@OpenAINewsroom',
  '@thsottiaux',
  '@gdb',
  '@jxnlco',
  '@GoogleDeepMind',
  '@OfficialLoganK',
  '@OriolVinyalsML',
  '@DynamicWebPaige',
  '@osanseviero',
  '@JeffDean',
];

export const DEFAULT_FOSTA_BASE_URL = 'https://codex.fosta.app/v1';

export const DEFAULT_FOSTA_MODELS = [
  {
    id: 'gpt-6.2-sol',
    label: 'gpt-6.2-sol (×1 · Mặc định, ngữ cảnh 500K, ổn định)',
  },
  {
    id: 'gpt-6-luna',
    label: 'gpt-6-luna (×0.5 · Nhanh, tiết kiệm nhất, ngữ cảnh 272K)',
  },
  {
    id: 'gpt-6.2-astra',
    label: 'gpt-6.2-astra (×2 · Mạnh nhất dòng GPT, ngữ cảnh 272K)',
  },
  {
    id: 'claude-sonnet-5',
    label: 'claude-sonnet-5 (×2 · Beta, cần đã nạp, cân bằng)',
  },
  {
    id: 'claude-opus-5-5',
    label: 'claude-opus-5-5 (×4 · Beta, cần đã nạp, rất mạnh)',
  },
  {
    id: 'claude-fable-5-1',
    label: 'claude-fable-5-1 (×8 · Beta, cần đã nạp, mạnh nhất)',
  },
];

export const DEFAULT_MODELS = [
  {
    id: 'gemini-3.8-flash',
    label: 'gemini-3.8-flash (Mặc định, nhanh, tối ưu tìm kiếm)',
  },
  {
    id: 'gemini-3.6-flash',
    label: 'gemini-3.6-flash (Ổn định, tiết kiệm)',
  },
  {
    id: 'gemini-4-argon',
    label: 'gemini-4-argon (Cân bằng, tổng hợp sâu)',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'gemini-4-hydrogen (Agentic và lập trình)',
  },
  {
    id: 'gemini-4-carbon',
    label: 'gemini-4-carbon (Phân tích chuyên sâu nhất)',
  },
];

export const DEMO_BRIEFING = {
  id: 'demo-briefing-sample',
  isDemo: true,
  createdAt: new Date().toISOString(),
  timeframeId: '24h',
  timeframeLabel: '24 giờ qua',
  model: 'demo-preview',
  sourceStats: { official_labs: 4, newsletters: 1 },
  topicLabels: [
    'Claude / Anthropic',
    'OpenAI & Codex',
    'Google Antigravity & Gemini',
    'BanXian / AI Tools & Tricks',
    'AI & Công nghệ nổi bật',
  ],
  handlesUsed: ['@zhuxufng154415', '@AnthropicAI', '@OpenAI', '@OfficialLoganK'],
  customFocus: '',
  searchQueries: [
    'Anthropic Claude latest news December 2026',
    'OpenAI Codex quota reset December 2026',
    'Google Antigravity Terms of Service update',
    'NVIDIA Nemotron 4 GTC December 2026',
  ],
  sources: [
    {
      title: 'Anthropic Research & Safety Blog',
      uri: 'https://www.anthropic.com/research',
      imageUrl: './icons/demo-editorial-safety.svg',
    },
    {
      title: 'OpenAI Codex Cloud Release Notes',
      uri: 'https://openai.com/index/codex-cloud',
      imageUrl: './icons/demo-editorial-cloud.svg',
    },
    { title: 'Google Antigravity Docs', uri: 'https://antigravity.google' },
    {
      title: 'Every · Local Multi-Agent Workflow',
      uri: 'https://every.to/agents',
      imageUrl: './icons/demo-editorial-agents.svg',
    },
    {
      title: 'NVIDIA Newsroom: GTC Nemotron 4',
      uri: 'https://nvidianews.nvidia.com/gtc-nemotron-4',
      imageUrl: './icons/demo-editorial-silicon.svg',
    },
  ],
  markdown: `> **Bản tin mẫu** dùng nội dung và hình ảnh minh họa để bạn xem trước cách trình bày.

## Claude / Anthropic
* **Chủ động hoãn pre-training & thử nghiệm mật mã hậu lượng tử:** Anthropic công bố kế hoạch rà soát alignment dài 6 tuần và công bố nghiên cứu chuẩn ML-KEM / ML-DSA trên tài liệu an toàn mới. [Anthropic Research](https://www.anthropic.com/research)

## OpenAI & Codex
* **Codex Cloud chạy trình duyệt & đồng bộ Pool ChatGPT Work:** Cho phép agent tự mở ứng dụng web đang viết, bấm kiểm tra giao diện và gộp hạn mức sử dụng toàn cầu. [OpenAI Codex Cloud](https://openai.com/index/codex-cloud)

## Google Antigravity & Gemini
* **Cập nhật Điều khoản Dịch vụ Antigravity:** Google tách biệt xử lý vi phạm theo từng sản phẩm và hỗ trợ chạy CLI headless qua công cụ chuẩn. [Google Antigravity Docs](https://antigravity.google)

## BanXian / AI Tools & Tricks
* **Xu hướng multi-agent cục bộ:** Cộng đồng dev chia sẻ workflow kết hợp **Claude Code + Codex + Antigravity** qua MCP và hook tự kiểm tra UI trước khi hoàn tất. [Every Agents](https://every.to/agents)

## AI & Công nghệ nổi bật
* **NVIDIA GTC:** Giới thiệu họ model mở **Nemotron 4** (nổi bật với Nemotron 4 Super cho coding agent) và **Nemotron 3.5 Decision** tối ưu định tuyến độ trễ thấp. [NVIDIA Newsroom](https://nvidianews.nvidia.com/gtc-nemotron-4)`,
};

export const DEFAULT_SOURCE_PACKS = [
  {
    id: 'x_social',
    label: 'X (Twitter) & Bluesky',
    description: 'Bài đăng gốc từ X, thread dài, luồng viral HN & Bluesky AI',
    defaultEnabled: true,
  },
  {
    id: 'official_labs',
    label: 'Phòng lab AI chính thức',
    description: 'OpenAI, Anthropic, Google DeepMind, Cursor, Hugging Face, NVIDIA, Meta AI, AWS',
    defaultEnabled: true,
  },
  {
    id: 'research_papers',
    label: 'Paper & Nghiên cứu',
    description: 'Hugging Face Daily Papers, arXiv cs.AI, Quanta Magazine, ScienceDaily',
    defaultEnabled: true,
  },
  {
    id: 'dev_oss',
    label: 'Dev, GitHub & Open Source',
    description: 'GitHub Trending Repos, Releases (Codex/Claude/Gemini CLI), Hacker News, Lobste.rs, Dev.to, Product Hunt',
    defaultEnabled: true,
  },
  {
    id: 'tech_press',
    label: 'Báo công nghệ & Tin rò rỉ',
    description: 'TestingCatalog, The Decoder, TechCrunch, Ars Technica, The Verge, MIT Tech Review, VentureBeat, Wired, IEEE',
    defaultEnabled: true,
  },
  {
    id: 'newsletters',
    label: 'Newsletter chuyên sâu',
    description: 'Simon Willison, Import AI, Sebastian Raschka, Interconnects, One Useful Thing',
    defaultEnabled: true,
  },
  {
    id: 'vn_global',
    label: 'Báo Việt & Tin tổng hợp',
    description: 'VnExpress Số Hóa, Dân Trí, Tuổi Trẻ, Tinh tế, Bing News & Google News đa nguồn',
    defaultEnabled: true,
  },
];
