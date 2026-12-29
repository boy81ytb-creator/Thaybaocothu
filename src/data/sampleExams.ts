import type { Exam } from '../types/exam';

export const SAMPLE_EXAMS: Exam[] = [
  {
    id: 'sample_toan12_fixed',
    grade: 'Toán 12',
    code: 'Đề mẫu 12-01',
    title: 'Đề kiểm tra Giải tích 12 (Đề mẫu)',
    mode: 'fixed',
    durationMinutes: 45,
    scoring: {
      part1Total: 4.5,
      part2PerItem: 0.25,
      part3Total: 1.5,
    },
    isSample: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    part1: [
      {
        id: 's12_p1_1',
        number: 1,
        content: 'Hàm số $y = x^3 - 3x^2 + 2$ đạt cực tiểu tại điểm nào sau đây?',
        options: [
          { key: 'A', text: '$x = 0$' },
          { key: 'B', text: '$x = 2$' },
          { key: 'C', text: '$x = -1$' },
          { key: 'D', text: '$x = 1$' },
        ],
        correctAnswer: 'B',
      },
      {
        id: 's12_p1_2',
        number: 2,
        content: 'Tính tích phân $I = \\int_0^1 (2x + 1)\\,dx$.',
        options: [
          { key: 'A', text: '$I = 1$' },
          { key: 'B', text: '$I = 2$' },
          { key: 'C', text: '$I = 3$' },
          { key: 'D', text: '$I = 4$' },
        ],
        correctAnswer: 'B',
      },
      {
        id: 's12_p1_3',
        number: 3,
        content: 'Đạo hàm của hàm số $f(x) = e^{2x} + \\ln x$ với $x > 0$ là:',
        options: [
          { key: 'A', text: "$f'(x) = 2e^{2x} + \\frac{1}{x}$" },
          { key: 'B', text: "$f'(x) = e^{2x} + \\frac{1}{x}$" },
          { key: 'C', text: "$f'(x) = 2e^{2x} + \\ln x$" },
          { key: 'D', text: "$f'(x) = \\frac{1}{2}e^{2x} + \\frac{1}{x}$" },
        ],
        correctAnswer: 'A',
      },
      {
        id: 's12_p1_4',
        number: 4,
        content:
          'Cho hàm số $y = f(x)$ có bảng giá trị như sau:\n<table><tbody><tr><th>$x$</th><td>$-2$</td><td>$0$</td><td>$1$</td><td>$3$</td></tr><tr><th>$f(x)$</th><td>$-1$</td><td>$4$</td><td>$2$</td><td>$5$</td></tr></tbody></table>\nGiá trị lớn nhất của hàm số trên tập $\\{-2; 0; 1; 3\\}$ là:',
        options: [
          { key: 'A', text: '$-1$' },
          { key: 'B', text: '$2$' },
          { key: 'C', text: '$4$' },
          { key: 'D', text: '$5$' },
        ],
        correctAnswer: 'D',
      },
    ],
    part2: [
      {
        id: 's12_p2_1',
        number: 1,
        content: 'Cho hàm số $f(x) = \\frac{2x - 1}{x - 1}$ có đồ thị $(C)$. Xét tính đúng/sai của các mệnh đề sau:',
        statements: [
          { key: 'a', text: 'Tập xác định của hàm số là $D = \\mathbb{R} \\setminus \\{1\\}$.', correct: true },
          { key: 'b', text: 'Đường tiệm cận ngang của đồ thị $(C)$ là $y = 1$.', correct: false },
          { key: 'c', text: 'Đạo hàm $f\'(x) = \\frac{-1}{(x - 1)^2} < 0$ với mọi $x \\ne 1$.', correct: true },
          { key: 'd', text: 'Hàm số đồng biến trên khoảng $(1; +\\infty)$.', correct: false },
        ],
      },
      {
        id: 's12_p2_2',
        number: 2,
        content: 'Cho hàm số $g(x) = \\int_0^x (3t^2 - 6t)\\,dt$. Xét các khẳng định sau:',
        statements: [
          { key: 'a', text: '$g(x) = x^3 - 3x^2$.', correct: true },
          { key: 'b', text: '$g(2) = -4$.', correct: true },
          { key: 'c', text: 'Điểm cực đại của hàm số $g(x)$ là $x = 2$.', correct: false },
          { key: 'd', text: '$g\'(1) = -3$.', correct: true },
        ],
      },
    ],
    part3: [
      {
        id: 's12_p3_1',
        number: 1,
        content: 'Tính giá trị của tích phân $\\int_0^2 \\left(x^2 + \\frac{1}{2}\\right)\\,dx$ (làm tròn đến hàng phần trăm, dùng dấu phẩy hoặc dấu chấm đều được).',
        correctAnswer: '3,67',
      },
      {
        id: 's12_p3_2',
        number: 2,
        content: 'Một vật chuyển động theo quy luật $s(t) = -t^3 + 6t^2 + 9t$ (mét). Vận tốc lớn nhất của vật trong khoảng thời gian chuyển động bằng bao nhiêu (m/s)?',
        correctAnswer: '21',
      },
    ],
  },
  {
    id: 'sample_toan10_bank',
    grade: 'Toán 10',
    code: 'Ngân hàng mẫu 10',
    title: 'Ngân hàng Toán 10 - Đại số & Vectơ (Đề mẫu)',
    mode: 'bank',
    durationMinutes: 30,
    scoring: {
      part1Total: 4.5,
      part2PerItem: 0.25,
      part3Total: 1.5,
    },
    bankConfig: {
      part1Count: 3,
      part2Count: 1,
      part3Count: 1,
    },
    isSample: true,
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    part1: [
      {
        id: 's10_p1_1',
        number: 1,
        content: 'Cho hai tập hợp $A = \\{1; 2; 3; 4\\}$ và $B = \\{3; 4; 5\\}$. Tập hợp $A \\cap B$ là:',
        options: [
          { key: 'A', text: '$\\{1; 2; 3; 4; 5\\}$' },
          { key: 'B', text: '$\\{3; 4\\}$' },
          { key: 'C', text: '$\\{1; 2\\}$' },
          { key: 'D', text: '$\\{5\\}$' },
        ],
        correctAnswer: 'B',
      },
      {
        id: 's10_p1_2',
        number: 2,
        content: 'Tập xác định của hàm số $y = \\sqrt{x - 3}$ là:',
        options: [
          { key: 'A', text: '$[3; +\\infty)$' },
          { key: 'B', text: '$(3; +\\infty)$' },
          { key: 'C', text: '$(-\\infty; 3]$' },
          { key: 'D', text: '$\\mathbb{R} \\setminus \\{3\\}$' },
        ],
        correctAnswer: 'A',
      },
      {
        id: 's10_p1_3',
        number: 3,
        content: 'Tọa độ đỉnh của parabol $(P): y = x^2 - 4x + 3$ là:',
        options: [
          { key: 'A', text: '$I(-2; 15)$' },
          { key: 'B', text: '$I(2; -1)$' },
          { key: 'C', text: '$I(2; 1)$' },
          { key: 'D', text: '$I(4; 3)$' },
        ],
        correctAnswer: 'B',
      },
      {
        id: 's10_p1_4',
        number: 4,
        content: 'Trong mặt phẳng $Oxy$, cho $\\overrightarrow{a} = (2; -1)$ và $\\overrightarrow{b} = (1; 4)$. Tích vô hướng $\\overrightarrow{a} \\cdot \\overrightarrow{b}$ bằng:',
        options: [
          { key: 'A', text: '$-2$' },
          { key: 'B', text: '$2$' },
          { key: 'C', text: '$6$' },
          { key: 'D', text: '$-6$' },
        ],
        correctAnswer: 'A',
      },
      {
        id: 's10_p1_5',
        number: 5,
        content: 'Nghiệm của bất phương trình $2x - 6 > 0$ là:',
        options: [
          { key: 'A', text: '$x < 3$' },
          { key: 'B', text: '$x \\ge 3$' },
          { key: 'C', text: '$x > 3$' },
          { key: 'D', text: '$x > -3$' },
        ],
        correctAnswer: 'C',
      },
      {
        id: 's10_p1_6',
        number: 6,
        content: 'Trong tam giác $ABC$, định lý côsin phát biểu là:',
        options: [
          { key: 'A', text: '$a^2 = b^2 + c^2 + 2bc\\cos A$' },
          { key: 'B', text: '$a^2 = b^2 + c^2 - bc\\cos A$' },
          { key: 'C', text: '$a^2 = b^2 + c^2 - 2bc\\cos A$' },
          { key: 'D', text: '$a^2 = b^2 + c^2 - 2bc\\sin A$' },
        ],
        correctAnswer: 'C',
      },
    ],
    part2: [
      {
        id: 's10_p2_1',
        number: 1,
        content: 'Cho hàm số bậc hai $y = -x^2 + 2x + 3$. Xét các mệnh đề sau:',
        statements: [
          { key: 'a', text: 'Đồ thị là một parabol quay bề lõm xuống dưới.', correct: true },
          { key: 'b', text: 'Trục đối xứng của đồ thị là đường thẳng $x = -1$.', correct: false },
          { key: 'c', text: 'Giá trị lớn nhất của hàm số là $4$.', correct: true },
          { key: 'd', text: 'Hàm số nghịch biến trên khoảng $(1; +\\infty)$.', correct: true },
        ],
      },
      {
        id: 's10_p2_2',
        number: 2,
        content: 'Cho ba điểm $A(1; 2)$, $B(3; 4)$, $C(5; 0)$. Xét các mệnh đề sau:',
        statements: [
          { key: 'a', text: '$\\overrightarrow{AB} = (2; 2)$.', correct: true },
          { key: 'b', text: 'Trung điểm đoạn thẳng $AB$ là $M(2; 3)$.', correct: true },
          { key: 'c', text: 'Độ dài đoạn thẳng $AB = 4$.', correct: false },
          { key: 'd', text: 'Ba điểm $A, B, C$ thẳng hàng.', correct: false },
        ],
      },
    ],
    part3: [
      {
        id: 's10_p3_1',
        number: 1,
        content: 'Tìm tổng các nghiệm của phương trình $x^2 - 5x + 6 = 0$.',
        correctAnswer: '5',
      },
      {
        id: 's10_p3_2',
        number: 2,
        content: 'Cho vectơ $\\overrightarrow{u} = (3; 4)$. Tính độ dài $|\\overrightarrow{u}|$.',
        correctAnswer: '5',
      },
    ],
  },
];
