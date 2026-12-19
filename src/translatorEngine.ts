import { pinyin as computePinyin } from "pinyin-pro";

export type LangCode = "vi" | "en" | "zh-Hans" | "zh-Hant" | "ja" | "ko";

export interface LangInfo {
  code: string;
  whisper: string;
  gtx: string;
  name: string;
  shortName: string;
  speech: string;
  hasRoman: boolean;
}

export const LANGS: Record<LangCode, LangInfo> = {
  vi: {
    code: "VI",
    whisper: "vi",
    gtx: "vi",
    name: "Tiếng Việt",
    shortName: "Tiếng Việt",
    speech: "vi-VN",
    hasRoman: false
  },
  en: {
    code: "EN",
    whisper: "en",
    gtx: "en",
    name: "Tiếng Anh",
    shortName: "Tiếng Anh",
    speech: "en-US",
    hasRoman: false
  },
  "zh-Hans": {
    code: "ZH",
    whisper: "zh",
    gtx: "zh-CN",
    name: "Tiếng Trung (Giản thể)",
    shortName: "Tiếng Trung",
    speech: "zh-CN",
    hasRoman: true
  },
  "zh-Hant": {
    code: "ZH",
    whisper: "zh",
    gtx: "zh-TW",
    name: "Tiếng Trung (Phồn thể)",
    shortName: "Tiếng Trung (Phồn)",
    speech: "zh-TW",
    hasRoman: true
  },
  ja: {
    code: "JA",
    whisper: "ja",
    gtx: "ja",
    name: "Tiếng Nhật",
    shortName: "Tiếng Nhật",
    speech: "ja-JP",
    hasRoman: true
  },
  ko: {
    code: "KO",
    whisper: "ko",
    gtx: "ko",
    name: "Tiếng Hàn",
    shortName: "Tiếng Hàn",
    speech: "ko-KR",
    hasRoman: true
  }
};

export function isValidLangCode(code: string | null | undefined): code is LangCode {
  return Boolean(code && code in LANGS);
}

interface OfflinePhrase {
  vi: string;
  en: string;
  zhS: string;
  zhT: string;
  py: string;
  ja: string;
  jaRm: string;
  ko: string;
  koRm: string;
}

const OFFLINE_PHRASES: OfflinePhrase[] = [
  // Greetings & Polite Expressions
  { vi: "xin chào bạn, khỏe không?", en: "Hello, how are you?", zhS: "你好，你好吗？", zhT: "你好，你好嗎？", py: "Nǐ hǎo, nǐ hǎo ma?", ja: "こんにちは、お元気ですか？", jaRm: "Kon'nichiwa, o-genki desu ka?", ko: "안녕하세요, 잘 지내세요?", koRm: "Annyeonghaseyo, jal jinaeseyo?" },
  { vi: "ờ, ngày mai bạn có bận gì không?", en: "Um, are you busy tomorrow?", zhS: "呃，你明天有什么事吗？", zhT: "呃，你明天有什麼事嗎？", py: "È, nǐ míngtiān yǒu shénme shì ma?", ja: "あの、明日は忙しいですか？", jaRm: "Ano, ashita wa isogashii desu ka?", ko: "저기, 내일 바쁘세요?", koRm: "Jeogi, naeil bappeuseyo?" },
  { vi: "bạn là ai?", en: "Who are you?", zhS: "你是哪个人？", zhT: "你是哪個人？", py: "Nǐ shì nǎge rén?", ja: "あなたはどなたですか？", jaRm: "Anata wa donata desu ka?", ko: "누구세요?", koRm: "Nuguseyo?" },
  { vi: "xin chào, rất vui được gặp bạn", en: "Hello, nice to meet you", zhS: "你好，很高兴认识你", zhT: "你好，很高興認識你", py: "Nǐ hǎo, hěn gāoxìng rènshi nǐ", ja: "こんにちは、初めまして", jaRm: "Kon'nichiwa, hajimemashite", ko: "안녕하세요, 만나서 반가워요", koRm: "Annyeonghaseyo, mannaseo bangawoyo" },
  { vi: "rất vui được gặp bạn", en: "Nice to meet you", zhS: "很高兴认识你", zhT: "很高興認識你", py: "Hěn gāoxìng rènshi nǐ", ja: "はじめまして、よろしくお願いします", jaRm: "Hajimemashite, yoroshiku onegaishimasu", ko: "만나서 반갑습니다", koRm: "Mannaseo bangapseumnida" },
  { vi: "xin chào", en: "Hello", zhS: "你好", zhT: "你好", py: "Nǐ hǎo", ja: "こんにちは", jaRm: "Kon'nichiwa", ko: "안녕하세요", koRm: "Annyeonghaseyo" },
  { vi: "chào buổi sáng", en: "Good morning", zhS: "早上好", zhT: "早上好", py: "Zǎoshang hǎo", ja: "おはようございます", jaRm: "Ohayou gozaimasu", ko: "좋은 아침이에요", koRm: "Joeun achimieyo" },
  { vi: "chào buổi chiều", en: "Good afternoon", zhS: "下午好", zhT: "下午好", py: "Xiàwǔ hǎo", ja: "こんにちは", jaRm: "Kon'nichiwa", ko: "안녕하세요", koRm: "Annyeonghaseyo" },
  { vi: "chào buổi tối", en: "Good evening", zhS: "晚上好", zhT: "晚上好", py: "Wǎnshang hǎo", ja: "こんばんは", jaRm: "Konbanwa", ko: "안녕하세요", koRm: "Annyeonghaseyo" },
  { vi: "chúc ngủ ngon", en: "Good night", zhS: "晚安", zhT: "晚安", py: "Wǎn'ān", ja: "おやすみなさい", jaRm: "Oyasuminasai", ko: "안녕히 주무세요", koRm: "Annyeonghi jumuseyo" },
  { vi: "bạn khỏe không?", en: "How are you?", zhS: "你好吗？", zhT: "你好嗎？", py: "Nǐ hǎo ma?", ja: "お元気ですか？", jaRm: "O-genki desu ka?", ko: "잘 지내세요?", koRm: "Jal jinaeseyo?" },
  { vi: "tôi khỏe, cảm ơn bạn", en: "I'm fine, thank you", zhS: "我很好，谢谢你", zhT: "我很好，謝謝你", py: "Wǒ hěn hǎo, xièxie nǐ", ja: "元気です、ありがとうございます", jaRm: "Genki desu, arigatou gozaimasu", ko: "잘 지내요, 감사합니다", koRm: "Jal jinaeyo, gamsahamnida" },
  { vi: "tên bạn là gì?", en: "What is your name?", zhS: "你叫什么名字？", zhT: "你叫什麼名字？", py: "Nǐ jiào shénme míngzi?", ja: "お名前は何ですか？", jaRm: "O-namae wa nan desu ka?", ko: "성함이 어떻게 되세요?", koRm: "Seonghami eotteoke doeseyo?" },
  { vi: "bạn đến từ đâu?", en: "Where are you from?", zhS: "你从哪里来？", zhT: "你從哪裡來？", py: "Nǐ cóng nǎlǐ lái?", ja: "どちらから来ましたか？", jaRm: "Dochira kara kimashita ka?", ko: "어디에서 오셨어요?", koRm: "Eodieseo osyeosseoyo?" },
  { vi: "tôi đến từ việt nam", en: "I am from Vietnam", zhS: "我来自越南", zhT: "我來自越南", py: "Wǒ láizì Yuènán", ja: "ベトナムから来ました", jaRm: "Betonamu kara kimashita", ko: "베트남에서 왔어요", koRm: "Beteunameseo wasseoyo" },
  { vi: "cảm ơn bạn rất nhiều", en: "Thank you very much", zhS: "非常感谢你", zhT: "非常感謝你", py: "Fēicháng gǎnxiè nǐ", ja: "どうもありがとうございます", jaRm: "Doumo arigatou gozaimasu", ko: "정말 감사합니다", koRm: "Jeongmal gamsahamnida" },
  { vi: "cảm ơn", en: "Thank you / Thanks", zhS: "谢谢", zhT: "謝謝", py: "Xièxie", ja: "ありがとうございます", jaRm: "Arigatou gozaimasu", ko: "감사합니다", koRm: "Gamsahamnida" },
  { vi: "không có gì", en: "You're welcome", zhS: "不客气", zhT: "不客氣", py: "Bù kèqi", ja: "どういたしまして", jaRm: "Douitashimashite", ko: "천만에요", koRm: "Cheonmaneyo" },
  { vi: "xin lỗi", en: "Excuse me / Sorry", zhS: "对不起", zhT: "對不起", py: "Duìbuqǐ", ja: "すみません", jaRm: "Sumimasen", ko: "죄송합니다", koRm: "Joesonghamnida" },
  { vi: "không sao đâu", en: "No problem / It's okay", zhS: "没关系", zhT: "沒關係", py: "Méi guānxi", ja: "大丈夫ですよ", jaRm: "Daijoubu desu yo", ko: "괜찮아요", koRm: "Gwaenchanayo" },
  { vi: "tạm biệt", en: "Goodbye", zhS: "再见", zhT: "再見", py: "Zàijiàn", ja: "さようなら", jaRm: "Sayounara", ko: "안녕히 가세요", koRm: "Annyeonghi gaseyo" },
  { vi: "hẹn gặp lại", en: "See you again", zhS: "回头见", zhT: "回頭見", py: "Huítóu jiàn", ja: "またお会いしましょう", jaRm: "Mata o-ai shimashou", ko: "또 만나요", koRm: "Tto mannayo" },
  { vi: "vâng", en: "Yes", zhS: "是的", zhT: "是的", py: "Shì de", ja: "はい", jaRm: "Hai", ko: "네", koRm: "Ne" },
  { vi: "không", en: "No", zhS: "不是", zhT: "不是", py: "Bù shì", ja: "いいえ", jaRm: "Iie", ko: "아니요", koRm: "Aniyo" },
  { vi: "được rồi", en: "Okay / All right", zhS: "好的", zhT: "好的", py: "Hǎo de", ja: "分かりました", jaRm: "Wakarimashita", ko: "알겠습니다", koRm: "Algesseumnida" },

  // Communication & Understanding
  { vi: "tôi hiểu rồi", en: "I understand", zhS: "我明白了", zhT: "我明白了", py: "Wǒ míngbái le", ja: "分かりました", jaRm: "Wakarimashita", ko: "이해했어요", koRm: "Ihaehaesseoyo" },
  { vi: "tôi không hiểu", en: "I don't understand", zhS: "我听不懂", zhT: "我聽不懂", py: "Wǒ tīng bù dǒng", ja: "分かりません", jaRm: "Wakarimasen", ko: "잘 모르겠어요", koRm: "Jal moreugesseoyo" },
  { vi: "xin hãy nói chậm hơn", en: "Please speak more slowly", zhS: "请说慢一点", zhT: "請說慢一點", py: "Qǐng shuō màn yīdiǎn", ja: "もう少しゆっくり話してください", jaRm: "Mou sukoshi yukkuri hanashite kudasai", ko: "조금 더 천천히 말해 주세요", koRm: "Jogeum deo cheoncheonhi malhae juseyo" },
  { vi: "bạn có thể nói lại không?", en: "Can you say that again?", zhS: "你能再说一遍吗？", zhT: "你能再說一遍嗎？", py: "Nǐ néng zài shuō yībiàn ma?", ja: "もう一度言っていただけますか？", jaRm: "Mou ichido itte itadakemasu ka?", ko: "다시 한번 말씀해 주시겠어요?", koRm: "Dasi hanbeon malsseumhae jusigesseoyo?" },
  { vi: "bạn có biết nói tiếng anh không?", en: "Do you speak English?", zhS: "你会说英语吗？", zhT: "你會說英語嗎？", py: "Nǐ huì shuō Yīngyǔ ma?", ja: "英語を話せますか？", jaRm: "Eigo o hanasemasu ka?", ko: "영어 할 줄 아세요?", koRm: "Yeongeo hal jul aseyo?" },
  { vi: "bạn có thể viết ra không?", en: "Can you write it down?", zhS: "你能写下来吗？", zhT: "你能寫下來嗎？", py: "Nǐ néng xiě xiàlái ma?", ja: "書いていただけますか？", jaRm: "Kaite itadakemasu ka?", ko: "적어 주실 수 있나요?", koRm: "Jeogeo jusil su innayo?" },
  { vi: "đợi một chút nhé", en: "Please wait a moment", zhS: "请等一下", zhT: "請等一下", py: "Qǐng děng yīxià", ja: "少々お待ちください", jaRm: "Shoushou omachi kudasai", ko: "잠깐만 기다려 주세요", koRm: "Jamkkanman gidaryeo juseyo" },
  { vi: "bạn có thể giúp tôi không?", en: "Can you help me?", zhS: "你能帮我吗？", zhT: "你能幫我嗎？", py: "Nǐ néng bāng wǒ ma?", ja: "手伝っていただけますか？", jaRm: "Tetsudatte itadakemasu ka?", ko: "좀 도와주시겠어요?", koRm: "Jom dowajusigesseoyo?" },
  { vi: "cho tôi hỏi", en: "Excuse me, may I ask", zhS: "请问一下", zhT: "請問一下", py: "Qǐngwèn yīxià", ja: "すみません、お聞きしたいのですが", jaRm: "Sumimasen, o-kiki shitai no desu ga", ko: "실례지만 여쭤볼게요", koRm: "Sillyejiman yeojjwobolgeyo" },

  // Travel, Directions & Transport
  { vi: "sân bay ở đâu?", en: "Where is the airport?", zhS: "机场在哪里？", zhT: "機場在哪裡？", py: "Jīchǎng zài nǎlǐ?", ja: "空港はどこですか？", jaRm: "Kuukou wa doko desu ka?", ko: "공항이 어디에 있나요?", koRm: "Gonghangi eodie innayo?" },
  { vi: "ga tàu ở đâu?", en: "Where is the train station?", zhS: "火车站在哪里？", zhT: "火車站在哪裡？", py: "Huǒchēzhàn zài nǎlǐ?", ja: "駅はどこですか？", jaRm: "Eki wa doko desu ka?", ko: "기차역이 어디에 있나요?", koRm: "Gichayeogi eodie innayo?" },
  { vi: "nhà vệ sinh ở đâu?", en: "Where is the restroom?", zhS: "洗手间在哪里？", zhT: "洗手間在哪裡？", py: "Xǐshǒujiān zài nǎlǐ?", ja: "トイレはどこですか？", jaRm: "Toire wa doko desu ka?", ko: "화장실이 어디예요?", koRm: "Hwajangsiri eodiyeyo?" },
  { vi: "khách sạn ở đâu?", en: "Where is the hotel?", zhS: "酒店在哪里？", zhT: "酒店在哪裡？", py: "Jiǔdiàn zài nǎlǐ?", ja: "ホテルはどこですか？", jaRm: "Hoteru wa doko desu ka?", ko: "호텔이 어디에 있나요?", koRm: "Hoteri eodie innayo?" },
  { vi: "tôi đi ga tokyo, đi tàu nào thì tiện nhất?", en: "I'm going to Tokyo Station, which train is best?", zhS: "我去东京站，坐哪趟电车最方便？", zhT: "我去東京站，坐哪趟電車最方便？", py: "Wǒ qù Dōngjīng zhàn, zuò nǎ tàng diànchē zuì fāngbiàn?", ja: "東京駅に行きたいのですが、どの電車が一番便利ですか？", jaRm: "Toukyou-eki ni ikitai no desu ga, dono densha ga ichiban benri desu ka?", ko: "도쿄역에 가려고 하는데 어떤 열차가 가장 편한가요?", koRm: "Dokyoyeoge garyeogo haneunde eotteon yeolchaga gajang pyeonhangayo?" },
  { vi: "đường tới bắc kinh có gì vui?", en: "What is fun on the way to Beijing?", zhS: "去北京路上有什么好玩的？", zhT: "去北京路上有什麼好玩的？", py: "Qù Běijīng lùshang yǒu shénme hǎowán de?", ja: "北京への道中に何か楽しいところはありますか？", jaRm: "Pekin e no douchuu ni nanika tanoshii tokoro wa arimasu ka?", ko: "베이징 가는 길에 재미있는 게 있나요?", koRm: "Beijing ganeun gire jaemiinneun ge innayo?" },
  { vi: "chỗ này cách đây bao xa?", en: "How far is it from here?", zhS: "这里离那儿有多远？", zhT: "這裡離那兒有多遠？", py: "Zhèlǐ lí nàr yǒu duō yuǎn?", ja: "ここからどのくらい遠いですか？", jaRm: "Koko kara dono kurai tooi desu ka?", ko: "여기서 얼마나 먼가요?", koRm: "Yeogiseo eolmana meongayo?" },
  { vi: "rẽ trái", en: "Turn left", zhS: "向左转", zhT: "向左轉", py: "Xiàng zuǒ zhuǎn", ja: "左に曲がってください", jaRm: "Hidari ni magatte kudasai", ko: "왼쪽으로 도세요", koRm: "Oenjjogeuro doseyo" },
  { vi: "rẽ phải", en: "Turn right", zhS: "向右转", zhT: "向右轉", py: "Xiàng yòu zhuǎn", ja: "右に曲がってください", jaRm: "Migi ni magatte kudasai", ko: "오른쪽으로 도세요", koRm: "Oreunjjogeuro doseyo" },
  { vi: "đi thẳng", en: "Go straight", zhS: "一直往前走", zhT: "一直往前走", py: "Yīzhí wǎng qián zǒu", ja: "まっすぐ行ってください", jaRm: "Massugu itte kudasai", ko: "직진하세요", koRm: "Jikjinhaseyo" },
  { vi: "cho tôi dừng ở đây", en: "Please stop here", zhS: "请在这里停", zhT: "請在這裡停", py: "Qǐng zài zhèlǐ tíng", ja: "ここで止めてください", jaRm: "Koko de tomete kudasai", ko: "여기서 세워 주세요", koRm: "Yeogiseo sewo juseyo" },
  { vi: "cho tôi đi đến địa chỉ này", en: "Please take me to this address", zhS: "请带我去这个地址", zhT: "請帶我去這個地址", py: "Qǐng dài wǒ qù zhège dìzhǐ", ja: "この住所までお願いします", jaRm: "Kono juusho made onegaishimasu", ko: "이 주소로 가 주세요", koRm: "I jusoro ga juseyo" },
  { vi: "tôi bị lạc đường", en: "I am lost", zhS: "我迷路了", zhT: "我迷路了", py: "Wǒ mílù le", ja: "道に迷いました", jaRm: "Michi ni mayoimashita", ko: "길을 잃었어요", koRm: "Gireul ireosseoyo" },
  { vi: "có wifi miễn phí không?", en: "Is there free Wi-Fi?", zhS: "有免费Wi-Fi吗？", zhT: "有免費Wi-Fi嗎？", py: "Yǒu miǎnfèi Wi-Fi ma?", ja: "無料Wi-Fiはありますか？", jaRm: "Muryou Wi-Fi wa arimasu ka?", ko: "무료 와이파이 있나요?", koRm: "Muryo waipai innayo?" },
  { vi: "mật khẩu wifi là gì?", en: "What is the Wi-Fi password?", zhS: "Wi-Fi密码是多少？", zhT: "Wi-Fi密碼是多少？", py: "Wi-Fi mìmǎ shì duōshao?", ja: "Wi-Fiのパスワードは何ですか？", jaRm: "Wi-Fi no pasuwaado wa nan desu ka?", ko: "와이파이 비밀번호가 뭐예요?", koRm: "Waipai bimilbeonhoga mwoyeyo?" },

  // Shopping & Money
  { vi: "cái này giá bao nhiêu?", en: "How much is this?", zhS: "这个多少钱？", zhT: "這個多少錢？", py: "Zhège duōshao qián?", ja: "これはいくらですか？", jaRm: "Kore wa ikura desu ka?", ko: "이것은 얼마예요?", koRm: "Igeoseun eolmayeyo?" },
  { vi: "bao nhiêu tiền?", en: "How much?", zhS: "多少钱？", zhT: "多少錢？", py: "Duōshao qián?", ja: "いくらですか？", jaRm: "Ikura desu ka?", ko: "얼마예요?", koRm: "Eolmayeyo?" },
  { vi: "đắt quá", en: "Too expensive", zhS: "太贵了", zhT: "太貴了", py: "Tài guì le", ja: "高すぎます", jaRm: "Takasugimasu", ko: "너무 비싸요", koRm: "Neomu bissayo" },
  { vi: "có thể giảm giá một chút không?", en: "Can you give a discount?", zhS: "可以便宜一点吗？", zhT: "可以便宜一點嗎？", py: "Kěyǐ piányi yīdiǎn ma?", ja: "少し安くしていただけますか？", jaRm: "Sukoshi yasuku shite itadakemasu ka?", ko: "조금 깎아 주실 수 있나요?", koRm: "Jogeum kkakka jusil su innayo?" },
  { vi: "tôi muốn mua cái này", en: "I want to buy this", zhS: "我想买这个", zhT: "我想買這個", py: "Wǒ xiǎng mǎi zhège", ja: "これを買いたいです", jaRm: "Kore o kaitai desu", ko: "이것 사고 싶어요", koRm: "Igeot sago sipeoyo" },
  { vi: "có chấp nhận thẻ tín dụng không?", en: "Do you accept credit cards?", zhS: "可以刷信用卡吗？", zhT: "可以刷信用卡嗎？", py: "Kěyǐ shuā xìnyòngkǎ ma?", ja: "クレジットカードは使えますか？", jaRm: "Kurejitto kaado wa tsukaemasu ka?", ko: "신용카드 되나요?", koRm: "Sinyongkadeu doenayo?" },
  { vi: "tôi trả bằng tiền mặt", en: "I will pay by cash", zhS: "我用现金付款", zhT: "我用現金付款", py: "Wǒ yòng xiànjīn fùkuǎn", ja: "現金で支払います", jaRm: "Genkin de shiharaimasu", ko: "현금으로 계산할게요", koRm: "Hyeongeumeuro gyesanhalgeyo" },
  { vi: "cho tôi xin hóa đơn", en: "May I have the receipt?", zhS: "请给我发票", zhT: "請給我發票", py: "Qǐng gěi wǒ fāpiào", ja: "レシートをください", jaRm: "Reshiito o kudasai", ko: "영수증 주세요", koRm: "Yeongsujeung juseyo" },
  { vi: "tôi chỉ xem thôi", en: "I am just looking", zhS: "我只是看看", zhT: "我只是看看", py: "Wǒ zhǐshì kànkan", ja: "見ているだけです", jaRm: "Mite iru dake desu", ko: "그냥 구경하는 거예요", koRm: "Geunyang gugyeonghaneun geoyeyo" },
  { vi: "có cỡ lớn hơn không?", en: "Do you have a larger size?", zhS: "有大一点的尺码吗？", zhT: "有大一點的尺碼嗎？", py: "Yǒu dà yīdiǎn de chǐmǎ ma?", ja: "もう少し大きいサイズはありますか？", jaRm: "Mou sukoshi ookii saizu wa arimasu ka?", ko: "더 큰 사이즈 있나요?", koRm: "Deo keun saijeu innayo?" },

  // Food & Restaurant
  { vi: "cho tôi xem thực đơn", en: "May I see the menu?", zhS: "请给我菜单", zhT: "請給我菜單", py: "Qǐng gěi wǒ càidān", ja: "メニューをください", jaRm: "Menyuu o kudasai", ko: "메뉴판 좀 주세요", koRm: "Menyupan jom juseyo" },
  { vi: "cho tôi gọi món", en: "I'd like to order", zhS: "我想点菜", zhT: "我想點菜", py: "Wǒ xiǎng diǎn cài", ja: "注文をお願いします", jaRm: "Chuumon o onegaishimasu", ko: "주문할게요", koRm: "Jumunhalgeyo" },
  { vi: "tính tiền giúp tôi", en: "Check please / Bill please", zhS: "请买单", zhT: "請買單", py: "Qǐng mǎidān", ja: "お会計お願いします", jaRm: "O-kaikei onegaishimasu", ko: "계산해 주세요", koRm: "Gyesanhae juseyo" },
  { vi: "cho tôi một ly nước", en: "A glass of water, please", zhS: "请给我一杯水", zhT: "請給我一杯水", py: "Qǐng gěi wǒ yī bēi shuǐ", ja: "お水をください", jaRm: "O-mizu o kudasai", ko: "물 한 잔 주세요", koRm: "Mul han jan juseyo" },
  { vi: "món này ngon quá", en: "This is very delicious", zhS: "这个很好吃", zhT: "這個很好吃", py: "Zhège hěn hào chī", ja: "これはとても美味しいです", jaRm: "Kore wa totemo oishii desu", ko: "이거 정말 맛있어요", koRm: "Igeo jeongmal masisseoyo" },
  { vi: "tôi không ăn cay", en: "I don't eat spicy food", zhS: "我不吃辣", zhT: "我不吃辣", py: "Wǒ bù chī là", ja: "辛いものは食べられません", jaRm: "Karai mono wa taberaremasen", ko: "매운 거 못 먹어요", koRm: "Maeun geo mot meogeoyo" },
  { vi: "đừng bỏ hành nhé", en: "No green onions, please", zhS: "请不要放葱", zhT: "請不要放蔥", py: "Qǐng bùyào fàng cōng", ja: "ネギ抜きでお願いします", jaRm: "Negi nuki de onegaishimasu", ko: "파 빼 주세요", koRm: "Pa ppae juseyo" },
  { vi: "cho tôi mang về", en: "To go / Takeaway, please", zhS: "请帮我打包", zhT: "請幫我打包", py: "Qǐng bāng wǒ dǎbāo", ja: "持ち帰りでお願いします", jaRm: "Mochikaeri de onegaishimasu", ko: "포장해 주세요", koRm: "Pojanghae juseyo" },
  { vi: "tôi bị dị ứng hải sản", en: "I am allergic to seafood", zhS: "我对海鲜过敏", zhT: "我對海鮮過敏", py: "Wǒ duì hǎixiān guòmǐn", ja: "シーフードアレルギーがあります", jaRm: "Shiifuudo arerugii ga arimasu", ko: "해산물 알레르기가 있어요", koRm: "Haesanmul allereugiga isseoyo" },
  { vi: "bạn ăn cơm chưa?", en: "Have you eaten yet?", zhS: "你吃饭了吗？", zhT: "你吃飯了嗎？", py: "Nǐ chīfàn le ma?", ja: "もうご飯食べましたか？", jaRm: "Mou gohan tabemashita ka?", ko: "식사하셨어요?", koRm: "Siksahasyeosseoyo?" },

  // Time, Schedule & Business
  { vi: "bây giờ là mấy giờ?", en: "What time is it now?", zhS: "现在几点了？", zhT: "現在幾點了？", py: "Xiànzài jǐ diǎn le?", ja: "今何時ですか？", jaRm: "Ima nan-ji desu ka?", ko: "지금 몇 시예요?", koRm: "Jigeum myeot siyeyo?" },
  { vi: "hôm nay thời tiết thế nào?", en: "How is the weather today?", zhS: "今天天气怎么样？", zhT: "今天天氣怎麼樣？", py: "Jīntiān tiānqì zěnmeyàng?", ja: "今日の天気はどうですか？", jaRm: "Kyou no tenki wa dou desu ka?", ko: "오늘 날씨 어때요?", koRm: "Oneul nalssi eottaeyo?" },
  { vi: "ngày mai chúng ta họp lúc 9 giờ sáng nhé", en: "Let's meet tomorrow at 9 AM", zhS: "明天上午9点我们开会吧", zhT: "明天上午9點我們開會吧", py: "Míngtiān shàngwǔ 9 diǎn wǒmen kāihuì ba", ja: "明日の午前9時に会議しましょう", jaRm: "Ashita no gozen 9-ji ni kaigi shimashou", ko: "내일 오전 9시에 회의합시다", koRm: "Naeil ojeon 9-sie hoeuihapsida" },
  { vi: "lịch họp hôm nay bắt đầu lúc mấy giờ?", en: "What time does today's meeting start?", zhS: "今天的会议几点开始？", zhT: "今天的會議幾點開始？", py: "Jīntiān de huìyì jǐ diǎn kāishǐ?", ja: "今日の会議は何時からですか？", jaRm: "Kyou no kaigi wa nan-ji kara desu ka?", ko: "오늘 회의는 몇 시에 시작하나요?", koRm: "Oneul hoeuineun myeot sie sijakanayo?" },
  { vi: "xin chào, ngày mai chúng ta họp lúc 9 giờ sáng nhé!", en: "Hello, let's meet tomorrow at 9 AM!", zhS: "你好，明天上午9点我们开会吧！", zhT: "你好，明天上午9點我們開會吧！", py: "Nǐ hǎo, míngtiān shàngwǔ 9 diǎn wǒmen kāihuì ba!", ja: "こんにちは、明日の午前9時に会議しましょう！", jaRm: "Kon'nichiwa, ashita no gozen 9-ji ni kaigi shimashou!", ko: "안녕하세요, 내일 오전 9시에 회의합시다!", koRm: "Annyeonghaseyo, naeil ojeon 9-sie hoeuihapsida!" },
  { vi: "chắc chắn rồi, tôi sẽ gửi ngay chiều nay", en: "Sure, I will send it this afternoon", zhS: "好的，我今天下午就发给你", zhT: "好的，我今天下午就發給你", py: "Hǎo de, wǒ jīntiān xiàwǔ jiù fā gěi nǐ", ja: "かしこまりました、今日の午後すぐお送りします", jaRm: "Kashikomarimashita, kyou no gogo sugu o-okuri shimasu", ko: "네, 오늘 오후에 바로 보내드릴게요", koRm: "Ne, oneul ohue baro bonaedeurilgeyo" },
  { vi: "hôm nay bạn có bận không?", en: "Are you busy today?", zhS: "你今天忙吗？", zhT: "你今天忙嗎？", py: "Nǐ jīntiān máng ma?", ja: "今日は忙しいですか？", jaRm: "Kyou wa isogashii desu ka?", ko: "오늘 바쁘세요?", koRm: "Oneul bappeuseyo?" },
  { vi: "tôi đang bận một chút", en: "I am a little busy", zhS: "我现在有点忙", zhT: "我現在有點忙", py: "Wǒ xiànzài yǒudiǎn máng", ja: "今少し忙しいです", jaRm: "Ima sukoshi isogashii desu", ko: "지금 좀 바빠요", koRm: "Jigeum jom bappayo" },
  { vi: "hẹn bạn ngày mai", en: "See you tomorrow", zhS: "明天见", zhT: "明天見", py: "Míngtiān jiàn", ja: "また明日", jaRm: "Mata ashita", ko: "내일 봐요", koRm: "Naeil bwayo" },
  { vi: "chúc bạn một ngày tốt lành", en: "Have a nice day", zhS: "祝你今天愉快", zhT: "祝你今天愉快", py: "Zhù nǐ jīntiān yúkuài", ja: "良い一日を", jaRm: "Yoi ichinichi o", ko: "좋은 하루 보내세요", koRm: "Joeun haru bonaeseyo" },
  { vi: "số điện thoại của bạn là gì?", en: "What is your phone number?", zhS: "你的电话号码是多少？", zhT: "你的電話號碼是多少？", py: "Nǐ de diànhuà hàomǎ shì duōshao?", ja: "電話番号は何番ですか？", jaRm: "Denwa bangou wa nan-ban desu ka?", ko: "전화번호가 어떻게 되세요?", koRm: "Jeonhwabeonhoga eotteoke doeseyo?" },
  { vi: "tôi sẽ gọi lại cho bạn sau", en: "I will call you back later", zhS: "我晚点再打给你", zhT: "我晚點再打給你", py: "Wǒ wǎndiǎn zài dǎ gěi nǐ", ja: "後で折り返しお電話します", jaRm: "Atode orikaeshi o-denwa shimasu", ko: "나중에 다시 전화할게요", koRm: "Najunge dasi jeonhwahalgeyo" },

  // Hotel & Stay
  { vi: "tôi muốn nhận phòng", en: "I would like to check in", zhS: "我想办理入住", zhT: "我想辦理入住", py: "Wǒ xiǎng bànlǐ rùzhù", ja: "チェックインをお願いします", jaRm: "Chekkuin o onegaishimasu", ko: "체크인하고 싶어요", koRm: "Chekeuinhago sipeoyo" },
  { vi: "tôi muốn trả phòng", en: "I would like to check out", zhS: "我想办理退房", zhT: "我想辦理退房", py: "Wǒ xiǎng bànlǐ tuìfáng", ja: "チェックアウトをお願いします", jaRm: "Chekkuauto o onegaishimasu", ko: "체크아웃하고 싶어요", koRm: "Chekeuauthago sipeoyo" },
  { vi: "phòng có bao gồm bữa sáng không?", en: "Is breakfast included?", zhS: "包含早餐吗？", zhT: "包含早餐嗎？", py: "Bāohán zǎocān ma?", ja: "朝食は付いていますか？", jaRm: "Choushoku wa tsuite imasu ka?", ko: "조식 포함되어 있나요?", koRm: "Josik pohamdoeeo innayo?" },
  { vi: "bạn có thể giữ hành lý giúp tôi không?", en: "Can you keep my luggage?", zhS: "能帮我寄存行李吗？", zhT: "能幫我寄存行李嗎？", py: "Néng bāng wǒ jìcún xíngli ma?", ja: "荷物を預かっていただけますか？", jaRm: "Nimotsu o azukatte itadakemasu ka?", ko: "짐 좀 맡겨 주실 수 있나요?", koRm: "Jim jom matgyeo jusil su innayo?" },

  // Emergency & Health
  { vi: "cứu tôi với", en: "Help me!", zhS: "救命！", zhT: "救命！", py: "Jiùmìng!", ja: "助けてください！", jaRm: "Tasukete kudasai!", ko: "도와주세요!", koRm: "Dowajuseyo!" },
  { vi: "gọi cảnh sát giúp tôi", en: "Please call the police", zhS: "请帮我报警", zhT: "請幫我報警", py: "Qǐng bāng wǒ bàojǐng", ja: "警察を呼んでください", jaRm: "Keisatsu o yonde kudasai", ko: "경찰을 불러 주세요", koRm: "Gyeongchareul bulleo juseyo" },
  { vi: "bệnh viện ở đâu?", en: "Where is the hospital?", zhS: "医院在哪里？", zhT: "醫院在哪裡？", py: "Yīyuàn zài nǎlǐ?", ja: "病院はどこですか？", jaRm: "Byouin wa doko desu ka?", ko: "병원이 어디에 있나요?", koRm: "Byeongwoni eodie innayo?" },
  { vi: "tôi thấy không khỏe", en: "I don't feel well", zhS: "我觉得不舒服", zhT: "我覺得不舒服", py: "Wǒ juéde bù shūfu", ja: "気分が悪いです", jaRm: "Kibun ga warui desu", ko: "몸이 안 좋아요", koRm: "Momi an joayo" },
  { vi: "hiệu thuốc ở đâu?", en: "Where is the pharmacy?", zhS: "药店在哪里？", zhT: "藥店在哪裡？", py: "Yàodiàn zài nǎlǐ?", ja: "薬局はどこですか？", jaRm: "Yakkyoku wa doko desu ka?", ko: "약국이 어디에 있나요?", koRm: "Yakgugi eodie innayo?" },
  { vi: "tôi bị mất ví", en: "I lost my wallet", zhS: "我的钱包丢了", zhT: "我的錢包丟了", py: "Wǒ de qiánbāo diū le", ja: "財布をなくしました", jaRm: "Saifu o nakushimashita", ko: "지갑을 잃어버렸어요", koRm: "Jigabeul ireobeoryeosseoyo" },
  { vi: "bạn có ổn không?", en: "Are you okay?", zhS: "你还好吗？", zhT: "你還好嗎？", py: "Nǐ hái hǎo ma?", ja: "大丈夫ですか？", jaRm: "Daijoubu desu ka?", ko: "괜찮으세요?", koRm: "Gwaenchaneuseyo?" }
];

const KO_INITIALS = [
  "g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"
];
const KO_MEDIALS = [
  "a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"
];
const KO_FINALS = [
  "", "k", "k", "k", "n", "n", "n", "t", "l", "l", "l", "l", "l", "l", "l", "l", "m", "p", "p", "t", "t", "ng", "t", "t", "k", "t", "p", "t"
];

export function romanizeHangul(str: string): string {
  if (!/[\uAC00-\uD7A3]/.test(str)) return "";
  let out = "";
  for (const ch of str) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const i = Math.floor(idx / 588);
      const m = Math.floor((idx % 588) / 28);
      const f = idx % 28;
      out += KO_INITIALS[i] + KO_MEDIALS[m] + KO_FINALS[f];
    } else {
      out += ch;
    }
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

export function toChinesePinyin(str: string): string {
  if (!/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(str)) return "";
  try {
    return computePinyin(str, { toneType: "symbol", nonZh: "consecutive" })
      .replace(/\s+([，。？！、；：,.?!;:])/g, "$1")
      .replace(/([（【「『“‘([\{])\s+/g, "$1")
      .replace(/\s+([）】」』”’)\]}])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
  } catch {
    return "";
  }
}

export function generateLocalRomanization(text: string, langCode: LangCode): string {
  if (!text || !text.trim()) return "";
  if (langCode === "zh-Hans" || langCode === "zh-Hant") {
    return toChinesePinyin(text);
  }
  if (langCode === "ko") {
    return romanizeHangul(text);
  }
  return "";
}

export interface TranslationResult {
  text: string;
  tRoman: string;
  sRoman: string;
  pinyin: string;
  detectedLang: string;
  offline?: boolean;
}

function fallbackPinyin(str: string): string {
  return toChinesePinyin(str);
}

function normalizePhraseKey(str: string): string {
  return str
    .trim()
    .toLowerCase()
    .replace(/[“”"'`‘’]/g, "")
    .replace(/[,.!?;:，。！？；：…]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pickOfflineText(e: OfflinePhrase, c: LangCode): string {
  if (c === "vi") return e.vi.charAt(0).toUpperCase() + e.vi.slice(1);
  if (c === "en") return e.en;
  if (c === "ja") return e.ja;
  if (c === "ko") return e.ko;
  if (c === "zh-Hant") return e.zhT;
  return e.zhS;
}

function pickOfflineRoman(e: OfflinePhrase, c: LangCode): string {
  if (c === "ja") return e.jaRm || "";
  if (c === "ko") return e.koRm || "";
  if (c.startsWith("zh")) return e.py || "";
  return "";
}

// Pre-sort longest-first so multi-word phrases always match before single words
const OFFLINE_PHRASES_BY_LEN = [...OFFLINE_PHRASES].sort((a, b) => b.vi.length - a.vi.length);

const EXTRA_OFFLINE_ALIASES: Array<{ match: string[]; vi: string }> = [
  { match: ["ありがとう", "どうも", "thank you", "thanks"], vi: "cảm ơn" },
  { match: ["ごめんなさい", "ごめん", "미안해요", "죄송해요"], vi: "xin lỗi" },
  { match: ["おやすみ", "잘 자요"], vi: "chúc ngủ ngon" },
  { match: ["おはよう", "좋은 아침"], vi: "chào buổi sáng" },
  { match: ["さよなら", "バイバイ", "잘 가요", "바이바이", "bye", "bye bye"], vi: "tạm biệt" },
  { match: ["괜찮아", "괜찮습니다", "it's ok", "its ok", "no worries"], vi: "không sao đâu" },
  { match: ["わかりました", "了解", "ok", "got it", "understood"], vi: "được rồi" },
  { match: ["わかりません", "知らない", "몰라요", "잘 몰라요"], vi: "tôi không hiểu" },
  { match: ["高すぎる", "비싸요", "expensive"], vi: "đắt quá" },
  { match: ["おいしい", "美味しい", "맛있어요", "delicious", "yummy"], vi: "món này ngon quá" },
  { match: ["トイレどこ", "화장실 어디"], vi: "nhà vệ sinh ở đâu?" },
  { match: ["助けて", "도와줘"], vi: "cứu tôi với" },
  { match: ["고마워요", "고마워", "고맙습니다"], vi: "cảm ơn" }
];

const OFFLINE_BY_VI = new Map<string, OfflinePhrase>();
for (const e of OFFLINE_PHRASES) {
  OFFLINE_BY_VI.set(normalizePhraseKey(e.vi), e);
}

function expandVariants(raw: string): string[] {
  if (!raw) return [];
  const parts = raw.includes("/") ? raw.split("/") : [raw];
  return parts.map(normalizePhraseKey).filter(Boolean);
}

function buildResultFromEntry(e: OfflinePhrase, src: LangCode, tgt: LangCode): TranslationResult {
  const outText = pickOfflineText(e, tgt).replace(/\s*\/\s*.+$/, "");
  const sRm = pickOfflineRoman(e, src);
  const tRm = pickOfflineRoman(e, tgt);
  return {
    text: outText,
    tRoman: tRm,
    sRoman: sRm,
    pinyin: tRm || sRm,
    detectedLang: src,
    offline: true
  };
}

function offlineLookup(text: string, src: LangCode, tgt: LangCode): TranslationResult | null {
  const norm = normalizePhraseKey(text);
  if (!norm) return null;

  for (const e of OFFLINE_PHRASES_BY_LEN) {
    const pool = [
      ...expandVariants(e.vi),
      ...expandVariants(e.en),
      ...expandVariants(e.zhS),
      ...expandVariants(e.zhT),
      ...expandVariants(e.ja),
      ...expandVariants(e.ko)
    ];
    if (pool.includes(norm)) {
      return buildResultFromEntry(e, src, tgt);
    }
  }

  for (const alias of EXTRA_OFFLINE_ALIASES) {
    if (alias.match.map(normalizePhraseKey).includes(norm)) {
      const e = OFFLINE_BY_VI.get(normalizePhraseKey(alias.vi));
      if (e) return buildResultFromEntry(e, src, tgt);
    }
  }

  // Soft partial match only for exact source phrases (word-boundary safe for Latin!)
  let out = text;
  let matchedAny = false;
  const isLatinSrc = src === "vi" || src === "en";
  for (const e of OFFLINE_PHRASES_BY_LEN) {
    const variants = expandVariants(pickOfflineText(e, src));
    const replacement = pickOfflineText(e, tgt).replace(/\s*\/\s*.+$/, "");
    for (const key of variants) {
      if (!key || key.length < (isLatinSrc ? 4 : 2)) continue;
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = isLatinSrc
        ? new RegExp(`(?<![A-Za-zÀ-ỹ])${escaped}(?![A-Za-zÀ-ỹ])`, "gi")
        : new RegExp(escaped, "gi");
      if (rx.test(out)) {
        out = out.replace(rx, replacement);
        matchedAny = true;
      }
    }
  }

  if (!matchedAny) return null;
  const fallbackRm = LANGS[tgt]?.hasRoman ? generateLocalRomanization(out, tgt) : "";
  const fallbackSrcRm = LANGS[src]?.hasRoman ? generateLocalRomanization(text, src) : "";
  return {
    text: out,
    tRoman: fallbackRm,
    sRoman: fallbackSrcRm,
    pinyin: fallbackRm || fallbackSrcRm,
    detectedLang: src,
    offline: true
  };
}

// ========================================================================
// HIGH-SPEED PARALLEL TRANSLATION ENGINE + PERSISTENT OFFLINE LRU CACHE
// ========================================================================
const CACHE_STORAGE_KEY = "hc_tx_cache_v5";
const CACHE_MAX = 1500;
const cache = new Map<string, TranslationResult>();

try {
  const saved = localStorage.getItem(CACHE_STORAGE_KEY) || sessionStorage.getItem("hc_tx_cache_v4");
  if (saved) {
    const entries = JSON.parse(saved);
    if (Array.isArray(entries)) {
      for (const [k, v] of entries) {
        if (typeof k === "string" && v && typeof v === "object" && typeof v.text === "string") {
          cache.set(k.toLowerCase(), v as TranslationResult);
        }
      }
    }
  }
} catch {
  // Ignore storage errors
}

let cacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
function setCache(key: string, val: TranslationResult): void {
  if (val.offline) return; // Never pollute persistent online cache with partial offline matches
  const normKey = key.toLowerCase();
  if (cache.has(normKey)) cache.delete(normKey);
  cache.set(normKey, val);
  while (cache.size > CACHE_MAX) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  if (cacheSaveTimer) clearTimeout(cacheSaveTimer);
  cacheSaveTimer = setTimeout(() => {
    try {
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Array.from(cache.entries()).slice(-600)));
    } catch {
      try {
        sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Array.from(cache.entries()).slice(-200)));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, 250);
}

function makeCacheKey(sl: string, tl: string, text: string): string {
  return `${sl}|${tl}|${text.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

// Synchronous 0ms lookup against persistent cache (and optional offline phrasebook)
export function getCachedTranslation(
  text: string,
  srcCode: LangCode,
  tgtCode: LangCode,
  includeOffline = true
): TranslationResult | null {
  const clean = text.trim();
  if (!clean) return null;
  if (srcCode === tgtCode) {
    const rm = LANGS[srcCode]?.hasRoman ? generateLocalRomanization(clean, srcCode) : "";
    return { text: clean, tRoman: rm, sRoman: rm, pinyin: rm, detectedLang: srcCode };
  }
  const sl = LANGS[srcCode]?.gtx || "auto";
  const tl = LANGS[tgtCode]?.gtx || "vi";
  const key = makeCacheKey(sl, tl, clean);
  if (cache.has(key)) {
    const hit = cache.get(key)!;
    return {
      ...hit,
      tRoman: hit.tRoman || generateLocalRomanization(hit.text, tgtCode),
      sRoman: hit.sRoman || generateLocalRomanization(clean, srcCode),
      pinyin:
        hit.pinyin ||
        (LANGS[tgtCode]?.hasRoman
          ? hit.tRoman || generateLocalRomanization(hit.text, tgtCode)
          : LANGS[srcCode]?.hasRoman
            ? hit.sRoman || generateLocalRomanization(clean, srcCode)
            : "")
    };
  }
  if (includeOffline) {
    return offlineLookup(clean, srcCode, tgtCode);
  }
  return null;
}

interface RawTranslation {
  text: string;
  tRoman: string;
  sRoman: string;
  detectedLang: string;
}

function createTimedSignal(outer: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuter = () => ctrl.abort();
  if (outer) {
    if (outer.aborted) ctrl.abort();
    else outer.addEventListener("abort", onOuter, { once: true });
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (outer) outer.removeEventListener("abort", onOuter);
    }
  };
}

export async function fetchGtx(
  text: string,
  sl: string,
  tl: string,
  signal?: AbortSignal,
  timeoutMs = 5500
): Promise<RawTranslation> {
  const timed = createTimedSignal(signal, timeoutMs);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { method: "GET", signal: timed.signal });
    if (!res.ok) throw new Error(`gtx ${res.status}`);
    const data = await res.json();
    let translated = "";
    const tRms: string[] = [];
    const sRms: string[] = [];
    if (Array.isArray(data) && Array.isArray(data[0])) {
      for (const seg of data[0]) {
        if (!Array.isArray(seg)) continue;
        if (typeof seg[0] === "string") {
          translated += seg[0];
        } else if (seg[0] === null && seg[1] === null) {
          if (typeof seg[2] === "string" && seg[2].trim()) tRms.push(seg[2].trim());
          if (typeof seg[3] === "string" && seg[3].trim()) sRms.push(seg[3].trim());
        }
      }
    }
    if (!translated.trim()) throw new Error("empty gtx");
    return {
      text: translated.trim(),
      tRoman: tRms.join(" ").trim(),
      sRoman: sRms.join(" ").trim(),
      detectedLang: typeof data[2] === "string" ? data[2] : sl
    };
  } finally {
    timed.cleanup();
  }
}

export async function fetchClients5(
  text: string,
  sl: string,
  tl: string,
  signal?: AbortSignal,
  timeoutMs = 5500
): Promise<RawTranslation> {
  const timed = createTimedSignal(signal, timeoutMs);
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { method: "GET", signal: timed.signal });
    if (!res.ok) throw new Error(`clients5 ${res.status}`);
    const data = await res.json();
    let translated = "";
    let detected = sl;
    if (Array.isArray(data) && data.length > 0) {
      if (typeof data[0] === "string") {
        translated = data[0];
      } else if (Array.isArray(data[0]) && typeof data[0][0] === "string") {
        translated = data[0][0];
        if (typeof data[0][1] === "string") detected = data[0][1];
      }
    }
    if (!translated.trim()) throw new Error("empty clients5");
    return {
      text: translated.trim(),
      tRoman: "",
      sRoman: "",
      detectedLang: detected
    };
  } finally {
    timed.cleanup();
  }
}

function pickReliableRoman(rawRoman: string | undefined, text: string, langCode: LangCode): string {
  const cleaned = (rawRoman || "").trim();
  if (langCode === "zh-Hans" || langCode === "zh-Hant") {
    // Prefer gtx romanization only if it is complete (no leftover raw Hanzi);
    // otherwise use pinyin-pro for 100% consistent, tone-marked Pinyin at 0ms!
    if (cleaned && !/[\u3400-\u9FFF]/.test(cleaned)) {
      return cleaned;
    }
    return toChinesePinyin(text);
  }
  if (langCode === "ko") {
    return cleaned || romanizeHangul(text);
  }
  return cleaned;
}

function buildTranslationResult(
  raw: Partial<RawTranslation> & { text: string },
  text: string,
  srcCode: LangCode,
  tgtCode: LangCode
): TranslationResult {
  const tRoman = LANGS[tgtCode]?.hasRoman ? pickReliableRoman(raw.tRoman, raw.text, tgtCode) : "";
  const sRoman = LANGS[srcCode]?.hasRoman ? pickReliableRoman(raw.sRoman, text, srcCode) : "";
  const pinyin = LANGS[tgtCode]?.hasRoman
    ? tRoman
    : LANGS[srcCode]?.hasRoman
      ? sRoman
      : "";
  return {
    text: raw.text,
    tRoman,
    sRoman,
    pinyin,
    detectedLang: raw.detectedLang || ""
  };
}

export interface TranslatePairOpts {
  signal?: AbortSignal;
  showPinyin?: boolean;
  fastInterim?: boolean;
  onFastText?: (fastText: string, fastRoman?: string) => void;
}

export async function translatePair(
  text: string,
  srcCode: LangCode,
  tgtCode: LangCode,
  opts: TranslatePairOpts = {}
): Promise<TranslationResult> {
  const { signal, onFastText, showPinyin = true, fastInterim = false } = opts;

  const clean = text.trim();
  if (!clean) {
    return { text: "", tRoman: "", sRoman: "", pinyin: "", detectedLang: "" };
  }
  if (srcCode === tgtCode) {
    const rm = LANGS[srcCode]?.hasRoman ? generateLocalRomanization(clean, srcCode) : "";
    return { text: clean, tRoman: rm, sRoman: rm, pinyin: rm, detectedLang: srcCode };
  }

  const sl = LANGS[srcCode]?.gtx || "auto";
  const tl = LANGS[tgtCode]?.gtx || "vi";
  const key = makeCacheKey(sl, tl, clean);

  // Instant 0ms persistent cache hit (works both online & offline!)
  const cached = getCachedTranslation(clean, srcCode, tgtCode, false);
  if (cached) {
    if (cache.has(key)) {
      cache.delete(key);
      cache.set(key, cached);
    }
    return cached;
  }

  // Instant 0ms offline fallback when browser reports no connection
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const offHit = offlineLookup(clean, srcCode, tgtCode);
    if (offHit) return offHit;
    const sRm = LANGS[srcCode]?.hasRoman ? generateLocalRomanization(clean, srcCode) : "";
    return {
      text: "",
      tRoman: "",
      sRoman: sRm,
      pinyin: sRm,
      detectedLang: srcCode,
      offline: true
    };
  }

  // Chinese (pinyin-pro) and Korean (local Hangul romanizer) compute 100% accurate phonetics locally at 0ms!
  // Only Japanese Kanji->Romaji benefits from waiting briefly for gtx dt=rm on final utterances.
  const needsRemoteRoman = !fastInterim && showPinyin && (srcCode === "ja" || tgtCode === "ja");
  const reqTimeoutMs = fastInterim ? 3200 : 5500;

  try {
    const gtxCtrl = new AbortController();
    const c5Ctrl = new AbortController();
    const onOuterAbort = () => {
      gtxCtrl.abort();
      c5Ctrl.abort();
    };
    if (signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      signal.addEventListener("abort", onOuterAbort, { once: true });
    }

    try {
      const pGtx = fetchGtx(clean, sl, tl, gtxCtrl.signal, reqTimeoutMs);
      const pC5 = fetchClients5(clean, sl, tl, c5Ctrl.signal, reqTimeoutMs);

      if (!needsRemoteRoman) {
        const winner = await Promise.any([pGtx, pC5]);
        gtxCtrl.abort();
        c5Ctrl.abort();
        const out = buildTranslationResult(winner, clean, srcCode, tgtCode);
        const missingJapaneseRoman =
          (srcCode === "ja" && !out.sRoman) || (tgtCode === "ja" && !out.tRoman);
        if (!missingJapaneseRoman) {
          setCache(key, out);
        }
        return out;
      }

      let c5Fast: RawTranslation | null = null;
      const pC5Wrapped = pC5.then((r) => {
        c5Fast = r;
        if (onFastText && r.text) {
          const fastRoman = LANGS[tgtCode]?.hasRoman
            ? generateLocalRomanization(r.text, tgtCode)
            : "";
          onFastText(r.text, fastRoman);
        }
        return r;
      });

      try {
        const first = await Promise.any([
          pGtx.then((r) => ({ src: "gtx" as const, val: r })),
          pC5Wrapped.then((r) => ({ src: "c5" as const, val: r }))
        ]);

        if (first.src === "gtx") {
          c5Ctrl.abort();
          const out = buildTranslationResult(first.val, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }

        const timedGtx = await Promise.race([
          pGtx.then((r) => r).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1600))
        ]);
        if (signal && signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        if (timedGtx) {
          const out = buildTranslationResult(timedGtx, clean, srcCode, tgtCode);
          setCache(key, out);
          return out;
        }
        gtxCtrl.abort();
        const out = buildTranslationResult(c5Fast!, clean, srcCode, tgtCode);
        // Do NOT cache incomplete Japanese without Romaji so future lookups can fetch it
        if (out.pinyin) {
          setCache(key, out);
        }
        return out;
      } catch (aggErr) {
        if (signal && signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        if (c5Fast) {
          const out = buildTranslationResult(c5Fast, clean, srcCode, tgtCode);
          if (out.pinyin) {
            setCache(key, out);
          }
          return out;
        }
        throw aggErr;
      }
    } finally {
      if (signal) signal.removeEventListener("abort", onOuterAbort);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
  }

  const offHit = offlineLookup(clean, srcCode, tgtCode);
  if (offHit) return offHit;
  const sRm = LANGS[srcCode]?.hasRoman ? generateLocalRomanization(clean, srcCode) : "";
  return {
    text: "",
    tRoman: "",
    sRoman: sRm,
    pinyin: sRm,
    detectedLang: srcCode,
    offline: true
  };
}

// ========================================================================
// 5-LANGUAGE AUTOMATIC 2-WAY DIRECTION DETECTION (VI · EN · ZH · JA · KO)
// ========================================================================
export const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
export const KANA_RE = /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/;
export const HAN_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const HANGUL_G_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g;
const KANA_G_RE = /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/g;
const HAN_G_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g;
const LATIN_WORD_G_RE = /[A-Za-zÀ-ỹ]+/g;
const VI_DIACRITIC_G_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/gi;
const FOREIGN_SCRIPT_RE = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u0590-\u05FF\u0370-\u03FF]/;

const ZH_COMMON_RE = /[你您们這这那没什嗎吗呢吧謝谢請请說说聽听個个們们會会見见哪谁怎里边儿钱对起觉]/g;
const JA_KANJI_RE = /[駅円広図売買飲払帰辺届違込済発薬楽転軽絵続読私様御]/g;

export const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
export const VI_WORDS_RE =
  /(?:xin\s+chao|cam\s+on|chung\s+ta|chao\s+ban|ngay\s+mai|bao\s+nhieu|tam\s+biet|hom\s+nay|bac\s+kinh|ha\s+noi|sai\s+gon|an\s+com|di\s+dau|co\s+gi)|\b(khong|duoc|nhieu|khoe|nguoi|tieng|viet|minh|chao|ngay|toi|ban|anh|em|chi|di|ve|nha|tien|gia|may|gio|roi|chua|nhe|nha|vang|nhung|cua|cho|voi|nay|kia|day|dau|sao|the|nao|vui|dep|ngon|muon|can|biet|hieu)\b/gi;
const EN_WORDS_RE =
  /\b(the|is|are|am|was|were|you|your|we|they|he|she|it|this|that|these|those|what|where|when|how|why|who|which|can|could|would|should|will|have|has|had|do|does|did|please|thank|thanks|sorry|hello|hi|good|morning|afternoon|evening|night|today|tomorrow|yesterday|yes|no|not|with|from|for|about|very|much|many|here|there|want|need|like|know|time|price|money|water|food|help)\b/gi;

export function fam(code: string | null | undefined): string {
  return code && code.startsWith("zh") ? "zh" : code || "";
}

export function isNoiseOrForeignHallucination(
  text: string,
  langLeft: LangCode,
  langRight: LangCode
): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  // Reject non-supported foreign scripts (Cyrillic, Arabic, Thai, Devanagari, Hebrew, Greek)
  if (FOREIGN_SCRIPT_RE.test(cleaned)) {
    const foreignChars = (cleaned.match(new RegExp(FOREIGN_SCRIPT_RE.source, "g")) || []).length;
    if (foreignChars >= Math.max(1, Math.floor(cleaned.length * 0.4))) return true;
  }
  const fLeft = fam(langLeft);
  const fRight = fam(langRight);
  const pairHasKo = fLeft === "ko" || fRight === "ko";
  const pairHasJa = fLeft === "ja" || fRight === "ja";
  const pairHasZh = fLeft === "zh" || fRight === "zh";

  const hangulCount = (cleaned.match(HANGUL_G_RE) || []).length;
  const kanaCount = (cleaned.match(KANA_G_RE) || []).length;
  const hanCount = (cleaned.match(HAN_G_RE) || []).length;
  const latinCount = (cleaned.match(/[A-Za-zÀ-ỹ]/g) || []).length;

  // Drop pure-script phantom hallucinations from languages NOT in the user's active pair
  if (!pairHasKo && hangulCount > 0 && latinCount === 0 && hanCount === 0 && kanaCount === 0) {
    return true;
  }
  if (!pairHasJa && kanaCount > 0 && latinCount === 0 && hanCount === 0 && hangulCount === 0) {
    return true;
  }
  if (!pairHasZh && !pairHasJa && hanCount > 0 && latinCount === 0 && hangulCount === 0) {
    return true;
  }
  return false;
}

export interface DetectedDirection {
  src: LangCode;
  tgt: LangCode;
  speaker: 1 | 2;
}

export function detectDirection(
  text: string,
  langLeft: LangCode,
  langRight: LangCode,
  audioLangHint?: string | null
): DetectedDirection {
  const fLeft = fam(langLeft);
  const fRight = fam(langRight);

  const pickSide = (targetFam: string): DetectedDirection | null => {
    if (fLeft === targetFam) return { src: langLeft, tgt: langRight, speaker: 1 };
    if (fRight === targetFam) return { src: langRight, tgt: langLeft, speaker: 2 };
    return null;
  };

  const hangulCount = (text.match(HANGUL_G_RE) || []).length;
  const kanaCount = (text.match(KANA_G_RE) || []).length;
  const hanCount = (text.match(HAN_G_RE) || []).length;
  const viDiacriticCount = (text.match(VI_DIACRITIC_G_RE) || []).length;
  const latinWords = text.match(LATIN_WORD_G_RE) || [];
  const latinWordCount = latinWords.length;

  // Weight CJK characters higher per character (~2.2x) because each character carries a full syllable/word
  const cjkWeight = (hangulCount + kanaCount + hanCount) * 2.2;
  const latinWeight = latinWordCount * 2.0 + viDiacriticCount * 2.5;

  // 1. Dominant CJK scripts (Hangul / Kana / Han)
  if (cjkWeight > 0 && cjkWeight >= latinWeight) {
    if (hangulCount > 0 && hangulCount >= kanaCount) {
      const m = pickSide("ko");
      if (m) return m;
    }
    if (kanaCount > 0) {
      const m = pickSide("ja");
      if (m) return m;
    }
    if (hanCount > 0) {
      const hasZh = fLeft === "zh" || fRight === "zh";
      const hasJa = fLeft === "ja" || fRight === "ja";
      if (hasZh && !hasJa) return pickSide("zh")!;
      if (hasJa && !hasZh) return pickSide("ja")!;
      if (hasZh && hasJa) {
        const zhHits = (text.match(ZH_COMMON_RE) || []).length;
        const jaHits = (text.match(JA_KANJI_RE) || []).length;
        if (zhHits !== jaHits) {
          return pickSide(zhHits > jaHits ? "zh" : "ja")!;
        }
        if (audioLangHint) {
          const hinted = pickSide(audioLangHint);
          if (hinted) return hinted;
        }
        return pickSide("zh")!;
      }
    }
  }

  // 2. Dominant Vietnamese diacritics
  if (viDiacriticCount > 0) {
    const m = pickSide("vi");
    if (m) return m;
  }

  // 3. Explicit audio hint (from single-language browser SpeechRecognition)
  if (audioLangHint) {
    const m = pickSide(audioLangHint);
    if (m) return m;
  }

  // 4. Non-Latin vs Latin language pairs (e.g., ZH/JA/KO <-> VI/EN)
  const nonLatinSet = new Set(["zh", "ja", "ko"]);
  const leftNonLatin = nonLatinSet.has(fLeft);
  const rightNonLatin = nonLatinSet.has(fRight);
  const hasNonLatin = hangulCount + kanaCount + hanCount > 0;

  if (!hasNonLatin) {
    if (leftNonLatin && !rightNonLatin) return { src: langRight, tgt: langLeft, speaker: 2 };
    if (rightNonLatin && !leftNonLatin) return { src: langLeft, tgt: langRight, speaker: 1 };
  } else {
    // Mixed script where Latin outweighed CJK, still check if only one side is Latin
    if (leftNonLatin && !rightNonLatin) return { src: langRight, tgt: langLeft, speaker: 2 };
    if (rightNonLatin && !leftNonLatin) return { src: langLeft, tgt: langRight, speaker: 1 };
  }

  // 5. Latin-to-Latin pair (VI <-> EN): balanced lexical scoring
  const viHits = (text.match(VI_WORDS_RE) || []).length;
  const enHits = (text.match(EN_WORDS_RE) || []).length;
  if (viHits > enHits) {
    const m = pickSide("vi");
    if (m) return m;
  }
  if (enHits > viHits) {
    const m = pickSide("en");
    if (m) return m;
  }
  if (viHits > 0) {
    const m = pickSide("vi");
    if (m) return m;
  }
  if (fLeft === "en" || fRight === "en") {
    const m = pickSide("en");
    if (m) return m;
  }

  return { src: langLeft, tgt: langRight, speaker: 1 };
}

// ========================================================================
// STUDIO 16kHz AUDIO DSP HELPERS
// ========================================================================
export function resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return new Float32Array(input);
  const ratio = inputRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  const inLen = input.length;
  for (let i = 0; i < outLen; i++) {
    const start = i * ratio;
    const end = start + ratio;
    const i0 = Math.floor(start);
    const i1 = Math.min(inLen - 1, Math.ceil(end));
    let sum = 0;
    let weight = 0;
    for (let j = i0; j <= i1; j++) {
      const w = Math.min(end, j + 1) - Math.max(start, j);
      if (w > 0) {
        sum += input[j] * w;
        weight += w;
      }
    }
    out[i] = weight > 0 ? sum / weight : input[Math.min(i0, inLen - 1)];
  }
  return out;
}

export function prepareSpeechSegment(raw16k: Float32Array): Float32Array | null {
  if (!raw16k || raw16k.length < 1600) return null;
  const n = raw16k.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = raw16k[i];
    sum += Number.isFinite(s) ? s : 0;
  }
  const mean = sum / n;

  let peak = 0;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const s = Number.isFinite(raw16k[i]) ? raw16k[i] : 0;
    const v = s - mean;
    const av = Math.abs(v);
    if (av > peak) peak = av;
    sq += v * v;
  }
  const rms = Math.sqrt(sq / n);
  if (!Number.isFinite(rms) || !Number.isFinite(peak) || rms < 0.0022 || peak < 0.0075) return null;

  const gain = Math.min(5.0, 0.78 / peak);
  const pad = 2400; // 150ms clean silence pad at 16kHz
  const out = new Float32Array(n + pad * 2);
  for (let i = 0; i < n; i++) {
    const s = Number.isFinite(raw16k[i]) ? raw16k[i] : 0;
    const scaled = (s - mean) * gain;
    out[pad + i] = scaled > 0.98 ? 0.98 : scaled < -0.98 ? -0.98 : scaled;
  }
  return out;
}

export function encodeWav16kBase64(samples: Float32Array): string {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 16000, true); // sample rate
  view.setUint32(28, 32000, true); // byte rate (16000 * 1 * 2)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

export function encodePcm16kBase64(samples: Float32Array): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(numSamples * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < numSamples; i++) {
    const raw = Number.isFinite(samples[i]) ? samples[i] : 0;
    const clamped = Math.max(-1, Math.min(1, raw));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

const DEGENERATE_BANG_RE = /(?:!![^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF\u3040-\u9FFF\uAC00-\uD7AF]?){3,}/;
const ASCII_SYMBOL_RE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g;

export function isCorruptedTranscript(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (DEGENERATE_BANG_RE.test(cleaned)) return true;
  const compact = cleaned.replace(/\s+/g, "");
  if (compact.length >= 6) {
    const symbols = (compact.match(ASCII_SYMBOL_RE) || []).length;
    if (symbols / compact.length > 0.42) return true;
  }
  return false;
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}
