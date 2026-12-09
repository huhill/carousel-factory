// 픽셀아트(8비트 게임) 그림 표시. 이미지 객체에 붙여 기억해서 되돌리기·보관함에서도 따라갑니다.
// 콜라주 썸네일에서 오리거나 흑백으로 바꾸지 않고, 기울이지 않고 붙이는 데 씁니다.

const marked = new WeakSet();
export const isPixel = (img) => Boolean(img) && marked.has(img);
export const markPixel = (img) => { if (img) marked.add(img); };
