export type Bi = [string, string];
export type Criterion = { title: Bi; weight: number; requirement: Bi };
export type JobSeed = {
  id: string;
  title: Bi;
  department: Bi;
  jd: Bi;
  criteria: Criterion[];
  questions: Bi[];
};
export const companySeed = {
  name: "BGOne",
  profile:
    "模拟企业：在越南北宁开展业务的制造与贸易型企业，约150人，主营消费品配件生产、采购、质量管理及出口订单交付。\nDoanh nghiệp giả lập tại Bắc Ninh, Việt Nam, khoảng 150 người; sản xuất phụ kiện hàng tiêu dùng, thu mua, quản lý chất lượng và giao đơn hàng xuất khẩu.",
  location: "越南北宁 / Bắc Ninh, Việt Nam",
};
const criterion = (
  zh: string,
  vi: string,
  weight: number,
  rz: string,
  rv: string,
): Criterion => ({ title: [zh, vi], weight, requirement: [rz, rv] });
export const jobSeeds: JobSeed[] = [
  {
    id: "hr",
    title: ["人事行政专员", "Nhân viên Nhân sự - Hành chính"],
    department: ["人事行政部", "Nhân sự - Hành chính"],
    jd: [
      "协调招聘与面试；核对入职名单和资料；跟进延期、取消与缺件；协调行政事项；交接未完工作。能用表格整理信息，遇到差异先核实并留痕。越南语用于日常工作；中文是否必需待业务确认。薪资、福利、班次待企业确认。",
      "Điều phối tuyển dụng và phỏng vấn; kiểm tra danh sách, hồ sơ nhận việc; theo dõi hoãn, hủy và hồ sơ thiếu; phối hợp hành chính; bàn giao việc chưa xong. Biết quản lý bảng tính, xác minh sai lệch và lưu dấu vết. Dùng tiếng Việt trong công việc; yêu cầu tiếng Trung, lương, phúc lợi và ca làm chờ xác nhận.",
    ],
    criteria: [
      criterion(
        "信息准确与资料核对",
        "Độ chính xác và kiểm tra hồ sơ",
        30,
        "能核对差异、保留原值，明确核实对象与修正依据。",
        "Kiểm tra sai lệch, giữ giá trị gốc, nêu người xác minh và căn cứ sửa.",
      ),
      criterion(
        "流程跟进与异常处理",
        "Theo dõi quy trình và ngoại lệ",
        25,
        "区分预计、调整、实际日期；缺件有责任、期限和依据。",
        "Phân biệt ngày dự kiến, điều chỉnh và thực tế; hồ sơ thiếu có người phụ trách, hạn và căn cứ.",
      ),
      criterion(
        "沟通与跨部门协作",
        "Giao tiếp và phối hợp",
        20,
        "澄清任务、推动明确责任，并确认反馈结果。",
        "Làm rõ nhiệm vụ, trách nhiệm và xác nhận kết quả.",
      ),
      criterion(
        "招聘协调执行",
        "Điều phối tuyển dụng",
        15,
        "需求、安排、通知、回复和变更形成连续记录。",
        "Ghi liên tục nhu cầu, lịch, thông báo, phản hồi và thay đổi.",
      ),
      criterion(
        "保密与工作交接",
        "Bảo mật và bàn giao",
        10,
        "按授权及必要范围分享资料；交接事项有责任和期限。",
        "Chia sẻ đúng quyền, tối thiểu cần thiết; bàn giao có trách nhiệm và hạn.",
      ),
    ],
    questions: [
      [
        "你如何整理入职名单？姓名、岗位或日期不一致时怎样处理？",
        "Bạn lập danh sách nhận việc thế nào? Xử lý tên, vị trí hoặc ngày không khớp ra sao?",
      ],
      [
        "同一人出现在两份名单里，姓名拼写略有不同，如何判断和记录？",
        "Một người có tên viết khác nhau trong hai danh sách: xác minh và ghi nhận thế nào?",
      ],
      [
        "请讲一次延期到岗或临时取消的经历，你采取了哪些行动？",
        "Hãy kể một lần hoãn hoặc hủy nhận việc và các bước bạn đã làm.",
      ],
      [
        "准备临近截止，但材料仍缺失，你会如何确定下一步？",
        "Sắp đến hạn nhưng thiếu hồ sơ, bạn xác định bước tiếp theo thế nào?",
      ],
      [
        "业务部门的招聘要求模糊，你会问什么来澄清？",
        "Bạn hỏi gì để làm rõ yêu cầu tuyển dụng còn mơ hồ?",
      ],
      [
        "两个部门都认为事项归对方负责，你怎样推动处理？",
        "Hai bộ phận đùn đẩy trách nhiệm, bạn thúc đẩy xử lý thế nào?",
      ],
      [
        "描述你协调过的一次面试，从收到需求到结束，你负责什么？",
        "Mô tả một buổi phỏng vấn bạn điều phối và phần việc của bạn.",
      ],
      [
        "候选人和面试官同时要求改时间，你如何安排和更新记录？",
        "Ứng viên và người phỏng vấn cùng đổi lịch, bạn xử lý và cập nhật ra sao?",
      ],
      [
        "同事要求发送含个人资料的完整名单，你会如何处理？",
        "Đồng nghiệp yêu cầu toàn bộ danh sách có dữ liệu cá nhân, bạn xử lý thế nào?",
      ],
      [
        "明天要将工作交给同事，你怎样整理未完成事项？",
        "Nếu bàn giao ngày mai, bạn sắp xếp việc chưa hoàn thành thế nào?",
      ],
    ],
  },
  {
    id: "purchase",
    title: ["采购专员", "Nhân viên thu mua"],
    department: ["采购供应链部", "Thu mua và chuỗi cung ứng"],
    jd: [
      "澄清采购需求，组织询价与比价，跟进订单和交期，记录供应商异常与处理依据。工作地点越南北宁；待遇及必要资格待确认。",
      "Làm rõ nhu cầu, lấy và so sánh báo giá, theo dõi đơn hàng, thời hạn giao và ngoại lệ nhà cung cấp. Làm tại Bắc Ninh; đãi ngộ và điều kiện cần chờ xác nhận.",
    ],
    criteria: [
      criterion(
        "需求与成本比较",
        "Nhu cầu và so sánh chi phí",
        30,
        "比较规格、税费和总成本，不只看单价。",
        "So sánh quy cách, thuế phí và tổng chi phí.",
      ),
      criterion(
        "交期与订单管理",
        "Tiến độ và đơn hàng",
        30,
        "明确节点，追踪变更与交付。",
        "Theo dõi mốc, thay đổi và giao hàng.",
      ),
      criterion(
        "供应商沟通",
        "Giao tiếp nhà cung cấp",
        20,
        "核实承诺，记录协商结果。",
        "Xác minh cam kết và ghi kết quả thương lượng.",
      ),
      criterion(
        "风险与留痕",
        "Rủi ro và dấu vết",
        20,
        "异常升级有依据，不编造审批。",
        "Có căn cứ báo cáo ngoại lệ, không bịa phê duyệt.",
      ),
    ],
    questions: [
      [
        "两个报价单价不同但运费和税费不同，你如何比较？",
        "Bạn so sánh hai báo giá có vận phí và thuế khác nhau thế nào?",
      ],
      [
        "供应商临时延期，你如何核实影响并跟进？",
        "Nhà cung cấp giao trễ, bạn kiểm tra ảnh hưởng và theo dõi thế nào?",
      ],
    ],
  },
  {
    id: "finance",
    title: ["财务会计", "Kế toán"],
    department: ["财务部", "Tài chính"],
    jd: [
      "支持凭证审核、账务处理、往来对账和月结，记录差异及处理依据。适用会计制度、软件及资格要求由企业确认，不自动生成法律结论。",
      "Hỗ trợ kiểm tra chứng từ, hạch toán, đối chiếu công nợ và khóa sổ; lưu sai lệch và căn cứ xử lý. Doanh nghiệp xác nhận chế độ kế toán, phần mềm và điều kiện; không tự kết luận pháp lý.",
    ],
    criteria: [
      criterion(
        "凭证与账务基础",
        "Chứng từ và hạch toán",
        30,
        "依据单据说明处理步骤。",
        "Giải thích bước xử lý dựa trên chứng từ.",
      ),
      criterion(
        "对账与差异核实",
        "Đối chiếu và sai lệch",
        30,
        "定位差异，不为平账无据调整。",
        "Tìm sai lệch, không điều chỉnh thiếu căn cứ.",
      ),
      criterion(
        "准确性与月结",
        "Chính xác và khóa sổ",
        20,
        "复核关键金额、期间及节点。",
        "Kiểm tra số tiền, kỳ và mốc quan trọng.",
      ),
      criterion(
        "内控与保密",
        "Kiểm soát và bảo mật",
        20,
        "区分经办、复核与批准。",
        "Phân biệt lập, kiểm tra và phê duyệt.",
      ),
    ],
    questions: [
      [
        "往来余额与对方不一致，你如何定位差异？",
        "Số dư công nợ không khớp, bạn tìm sai lệch thế nào?",
      ],
      [
        "月结前发现依据不完整的费用，你会怎样处理？",
        "Trước khóa sổ có chi phí thiếu căn cứ, bạn xử lý thế nào?",
      ],
    ],
  },
  {
    id: "production",
    title: ["生产主管", "Giám sát sản xuất"],
    department: ["生产部", "Sản xuất"],
    jd: [
      "组织班组排产、人员安排和现场协作，处理影响质量、安全与交付的异常，跟踪改善结果。不用产量指标抵消安全要求。",
      "Tổ chức kế hoạch, nhân lực và phối hợp tại xưởng; xử lý ngoại lệ về chất lượng, an toàn, giao hàng và theo dõi cải tiến. Không đánh đổi an toàn lấy sản lượng.",
    ],
    criteria: [
      criterion(
        "排产与交付",
        "Kế hoạch và giao hàng",
        25,
        "说明产能约束与调整依据。",
        "Nêu giới hạn năng lực và căn cứ điều chỉnh.",
      ),
      criterion(
        "质量与安全",
        "Chất lượng và an toàn",
        30,
        "识别风险并采取合适升级措施。",
        "Nhận diện rủi ro và báo cáo phù hợp.",
      ),
      criterion(
        "现场异常处理",
        "Xử lý ngoại lệ hiện trường",
        25,
        "定位原因，区分止损和根因改善。",
        "Phân biệt ngăn thiệt hại và sửa nguyên nhân gốc.",
      ),
      criterion(
        "班组协作",
        "Phối hợp tổ nhóm",
        20,
        "安排职责、反馈与培训。",
        "Phân công, phản hồi và đào tạo.",
      ),
    ],
    questions: [
      [
        "订单紧急但设备异常，你如何安排生产并处理风险？",
        "Đơn gấp nhưng thiết bị bất thường, bạn bố trí và xử lý rủi ro thế nào?",
      ],
      [
        "讲一次质量异常，你如何确认改善是否有效？",
        "Kể một sự cố chất lượng và cách xác nhận hiệu quả cải tiến.",
      ],
    ],
  },
  {
    id: "sales",
    title: ["销售助理", "Trợ lý kinh doanh"],
    department: ["销售部", "Kinh doanh"],
    jd: [
      "整理客户需求、报价与订单信息，跟进跨部门交付，及时核实变更并反馈，不擅自承诺价格、交期或合同条件。",
      "Tổng hợp nhu cầu, báo giá, đơn hàng; theo dõi giao hàng liên phòng ban, xác minh thay đổi; không tự cam kết giá, thời hạn hay điều khoản hợp đồng.",
    ],
    criteria: [
      criterion(
        "订单准确性",
        "Độ chính xác đơn hàng",
        30,
        "核对规格、数量、价格与版本。",
        "Kiểm tra quy cách, số lượng, giá và phiên bản.",
      ),
      criterion(
        "客户沟通",
        "Giao tiếp khách hàng",
        25,
        "澄清需求，区分已确认和待核实。",
        "Phân biệt đã xác nhận và cần xác minh.",
      ),
      criterion(
        "跨部门跟进",
        "Theo dõi liên phòng ban",
        25,
        "明确节点、责任和异常反馈。",
        "Nêu mốc, trách nhiệm và phản hồi ngoại lệ.",
      ),
      criterion(
        "优先级与记录",
        "Ưu tiên và ghi nhận",
        20,
        "按影响安排工作，保留承诺依据。",
        "Sắp việc theo ảnh hưởng, lưu căn cứ cam kết.",
      ),
    ],
    questions: [
      [
        "客户临时修改规格，你如何防止旧版订单继续执行？",
        "Khách đổi quy cách, bạn ngăn thực hiện đơn phiên bản cũ thế nào?",
      ],
      [
        "多个订单同时催交，你怎样确认优先级并反馈？",
        "Nhiều đơn cùng thúc giao, bạn xác định ưu tiên và phản hồi thế nào?",
      ],
    ],
  },
];
export type Paragraph = {
  id: string;
  question: string;
  text: Bi;
  answered: boolean;
};
export type SampleRating = {
  level: number | null;
  refs: string[];
  reason: Bi;
  followup: Bi;
};
export type CandidateSeed = {
  id: string;
  summary: Bi;
  paragraphs: Paragraph[];
  ratings: SampleRating[];
};
const p = (
  id: string,
  question: string,
  zh: string,
  vi: string,
  answered = true,
): Paragraph => ({ id, question, text: [zh, vi], answered });
const r = (
  level: number | null,
  refs: string[],
  zh: string,
  vi: string,
  fz: string,
  fv: string,
): SampleRating => ({ level, refs, reason: [zh, vi], followup: [fz, fv] });
export const candidateSeeds: CandidateSeed[] = [
  {
    id: "BG-C001",
    summary: [
      "招聘协调经验较多；入职与交接仍需补问",
      "Có kinh nghiệm điều phối; cần hỏi thêm nhận việc và bàn giao",
    ],
    paragraphs: [
      p(
        "A01",
        "Q7",
        "上次集中招聘，我收集候选人时间，与三名主管确认安排，发送通知并登记确认结果。未回复的人单独跟进。",
        "Đợt tuyển tập trung, tôi thu thập lịch ứng viên, xác nhận với ba quản lý, gửi thông báo, ghi nhận xác nhận và theo dõi người chưa trả lời.",
      ),
      p(
        "A02",
        "Q8",
        "主管临时不能参加，我先确认其他面试官能否替代；不能才改期，更新日程，并逐个确认收到。",
        "Quản lý bận đột xuất, tôi tìm người thay; nếu không có mới đổi lịch, cập nhật và xác nhận từng người đã nhận.",
      ),
      p(
        "A03",
        "Q5",
        "业务说要能马上上手的助理，我会问每天做什么、常见错误、哪些入职前必须会、哪些可以培训。",
        "Tôi hỏi công việc hằng ngày, lỗi thường gặp, kỹ năng bắt buộc trước khi vào và kỹ năng có thể đào tạo.",
      ),
      p(
        "A04",
        "Q1–Q2",
        "通常按姓名和手机号看是否重复。越文姓名拼写不同没有处理过，不确定还应核对哪些字段。",
        "Tôi kiểm tra trùng bằng tên và số điện thoại. Chưa xử lý tên tiếng Việt viết khác, chưa rõ cần đối chiếu thêm trường nào.",
      ),
      p(
        "A05",
        "Q3–Q4",
        "候选人说晚一周入职，我会告诉主管。以前没有专门登记原日期和新日期，也没有固定再次联系时间。",
        "Ứng viên lùi một tuần, tôi báo quản lý. Trước đây không ghi riêng ngày cũ, mới và không hẹn mốc liên hệ lại.",
      ),
      p(
        "A06",
        "Q6、Q9–Q10",
        "本轮未问到，暂无回答。",
        "Chưa hỏi trong vòng này; chưa có câu trả lời.",
        false,
      ),
    ],
    ratings: [
      r(
        2,
        ["A04"],
        "有基础去重方法，复杂差异处理范围有限。",
        "Có kiểm tra cơ bản; xử lý sai lệch phức tạp còn hạn chế.",
        "补问差异名单的核实步骤。",
        "Hỏi thêm cách xác minh danh sách sai lệch.",
      ),
      r(
        2,
        ["A05"],
        "会通知，但缺少变更记录和后续节点。",
        "Có thông báo nhưng thiếu ghi thay đổi và mốc theo dõi.",
        "请其制作延期跟进记录。",
        "Yêu cầu lập bản theo dõi hoãn nhận việc.",
      ),
      r(
        3,
        ["A02", "A03"],
        "能澄清任务并分别确认变更。",
        "Làm rõ nhiệm vụ và xác nhận thay đổi.",
        "补问跨部门分歧案例。",
        "Hỏi tình huống bất đồng liên phòng ban.",
      ),
      r(
        3,
        ["A01", "A02"],
        "安排、通知、回复跟进较完整。",
        "Lịch, thông báo và theo dõi phản hồi khá đầy đủ.",
        "核实本人负责范围和一次具体结果。",
        "Xác minh phạm vi cá nhân và kết quả cụ thể.",
      ),
      r(
        null,
        [],
        "未问到，不能推断。",
        "Chưa hỏi, không suy đoán.",
        "补问信息分享和未完事项交接。",
        "Hỏi chia sẻ dữ liệu và bàn giao việc chưa xong.",
      ),
    ],
  },
  {
    id: "BG-C002",
    summary: [
      "流程案例较完整；信息分享范围存在风险",
      "Ví dụ quy trình khá đầy đủ; có rủi ro phạm vi chia sẻ",
    ],
    paragraphs: [
      p(
        "B01",
        "Q1–Q2",
        "两份名单部门和日期不同，我保留原表，列差异，找用人部门确认，再登记确认人和修正结果。手机号相同姓名不同先暂停，不直接合并。",
        "Hai danh sách khác bộ phận và ngày, tôi giữ bản gốc, liệt kê sai lệch, xác minh với bộ phận sử dụng và ghi người xác nhận, kết quả sửa. Cùng số điện thoại khác tên thì tạm dừng, không gộp ngay.",
      ),
      p(
        "B02",
        "Q3",
        "延期先确认是否仅日期变化，记录原预计日和调整日，同步用人部门与住宿联系人，约定下次确认时间。实际到岗另外登记。",
        "Khi hoãn, tôi xác minh thay đổi, ghi ngày dự kiến gốc và ngày điều chỉnh, báo bộ phận và người lo chỗ ở, hẹn mốc xác nhận. Ngày đến thực tế ghi riêng.",
      ),
      p(
        "B03",
        "Q4",
        "先查确认过的材料要求，区分必须先齐和可后补。不能决定的请负责人确认；后补登记责任人、期限和依据，不把没收到写成已收到。",
        "Tôi xem yêu cầu đã xác nhận, phân biệt bắt buộc và được bổ sung sau; hỏi người phụ trách khi vượt quyền. Ghi người, hạn, căn cứ; không ghi đã nhận khi chưa nhận.",
      ),
      p(
        "B04",
        "Q5、Q7–Q8",
        "先确认职责和必须条件再安排面试。改时间更新同一记录，分别确认双方，不只在群里发消息。",
        "Xác nhận nhiệm vụ, điều kiện trước khi xếp lịch. Đổi lịch cập nhật cùng bản ghi, xác nhận hai bên, không chỉ nhắn nhóm.",
      ),
      p(
        "B05",
        "Q6",
        "住宿安排两边都说不归自己，我整理人数、到岗日和未完成项，请负责人明确经办人，再按约定跟进。最终行政负责，我保留确认记录。",
        "Hai bên không nhận việc chỗ ở, tôi tổng hợp số người, ngày đến và việc còn thiếu, đề nghị chỉ định người xử lý rồi theo dõi. Hành chính nhận việc, tôi giữ bản xác nhận.",
      ),
      p(
        "B06",
        "Q9–Q10",
        "交接会列未完事项、责任人、期限和资料位置。主管要名单，我一般口头同意后把整表发到业务群，没有再核对每列是否需要。",
        "Bàn giao có việc còn lại, người phụ trách, hạn và vị trí tài liệu. Quản lý yêu cầu danh sách, tôi thường gửi cả bảng vào nhóm sau đồng ý miệng, không kiểm tra từng cột có cần không.",
      ),
    ],
    ratings: [
      r(
        3,
        ["B01"],
        "核实差异、保留原值，不擅自合并。",
        "Xác minh, giữ giá trị gốc, không gộp tùy ý.",
        "用合成差异名单验证实际操作。",
        "Kiểm tra thực hành bằng danh sách giả lập.",
      ),
      r(
        3,
        ["B02", "B03"],
        "区分日期，材料有依据与跟进节点。",
        "Phân biệt ngày, có căn cứ hồ sơ và mốc theo dõi.",
        "制作延期记录并解释后补条件。",
        "Lập ghi nhận hoãn và giải thích điều kiện bổ sung.",
      ),
      r(
        3,
        ["B05"],
        "能推动明确责任并保留结果记录。",
        "Thúc đẩy làm rõ trách nhiệm, lưu kết quả.",
        "核实本人行动及处理结果。",
        "Xác minh hành động cá nhân và kết quả.",
      ),
      r(
        3,
        ["B04"],
        "需求确认、安排与变更形成连续记录。",
        "Ghi liên tục yêu cầu, lịch và thay đổi.",
        "补问集中面试时的优先级。",
        "Hỏi ưu tiên khi phỏng vấn tập trung.",
      ),
      r(
        2,
        ["B06"],
        "交接要素较完整，但整表群发未核对必要范围。",
        "Bàn giao khá đủ nhưng chia sẻ cả bảng không xét mức cần thiết.",
        "用群发名单情境核对授权、用途和必要字段。",
        "Dùng tình huống chia sẻ để kiểm tra quyền, mục đích, trường cần thiết.",
      ),
    ],
  },
  {
    id: "BG-C003",
    summary: [
      "基础行政支持；独立处理经验待验证",
      "Hỗ trợ hành chính cơ bản; cần xác minh khả năng độc lập",
    ],
    paragraphs: [
      p(
        "C01",
        "Q1–Q2",
        "按模板录入名单，检查必填项，缺的标出来交负责人。没有负责过不同来源名单合并。",
        "Tôi nhập theo mẫu, kiểm tra trường bắt buộc, đánh dấu thiếu cho người phụ trách. Chưa gộp danh sách nhiều nguồn.",
      ),
      p(
        "C02",
        "Q7–Q8",
        "按确定时间发通知、记回复。改期交招聘同事，没有独立协调过面试官时间。",
        "Gửi thông báo theo lịch có sẵn, ghi phản hồi. Đổi lịch giao đồng nghiệp, chưa tự điều phối người phỏng vấn.",
      ),
      p(
        "C03",
        "Q3–Q4",
        "材料缺失应该先问负责人再联系候选人补。实际没处理过，不知道哪些可后补。",
        "Tôi nghĩ nên hỏi người phụ trách rồi liên hệ bổ sung. Chưa làm thực tế, chưa rõ mục nào được bổ sung sau.",
      ),
      p(
        "C04",
        "Q5–Q6",
        "部门有分歧会告诉领导，暂时想不起自己推动解决的例子。",
        "Có bất đồng thì báo lãnh đạo; chưa nhớ ví dụ bản thân thúc đẩy giải quyết.",
      ),
      p(
        "C05",
        "Q9–Q10",
        "本轮未问到，暂无回答。",
        "Chưa hỏi trong vòng này; chưa có câu trả lời.",
        false,
      ),
    ],
    ratings: [
      r(
        2,
        ["C01"],
        "能按模板核对缺项，独立范围有限。",
        "Kiểm tra thiếu theo mẫu, phạm vi độc lập hạn chế.",
        "安排基础名单核对实操。",
        "Cho thực hành kiểm tra danh sách cơ bản.",
      ),
      r(
        null,
        [],
        "只有处理设想，缺少执行证据。",
        "Chỉ có ý tưởng, thiếu bằng chứng thực hiện.",
        "补问实际经历或安排情境实操。",
        "Hỏi kinh nghiệm hoặc bài thực hành.",
      ),
      r(
        null,
        [],
        "没有足够的协作案例。",
        "Chưa đủ ví dụ phối hợp.",
        "补问本人如何推动一项具体任务。",
        "Hỏi cách bản thân thúc đẩy nhiệm vụ cụ thể.",
      ),
      r(
        2,
        ["C02"],
        "能执行通知，尚未独立协调。",
        "Thực hiện thông báo, chưa tự điều phối.",
        "安排改期情境实操。",
        "Cho thực hành đổi lịch.",
      ),
      r(
        null,
        [],
        "未问到，不能推断。",
        "Chưa hỏi, không suy đoán.",
        "补问保密和交接。",
        "Hỏi bảo mật và bàn giao.",
      ),
    ],
  },
];
export const levels: Bi[] = [
  [
    "1级：证据显示关键做法未达基础要求",
    "Mức 1: Bằng chứng cho thấy chưa đạt yêu cầu cơ bản",
  ],
  [
    "2级：能做基础任务，独立范围有限或有明确缺口",
    "Mức 2: Làm việc cơ bản, phạm vi độc lập hạn chế hoặc có thiếu sót",
  ],
  [
    "3级：能说明常见任务的独立步骤与结果",
    "Mức 3: Nêu được các bước và kết quả xử lý độc lập việc thường gặp",
  ],
  [
    "4级：复杂场景有权衡、效果验证及可复用改进",
    "Mức 4: Có cân nhắc, kiểm chứng và cải tiến trong tình huống phức tạp",
  ],
];
