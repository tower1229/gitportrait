/**
 * 计算图片的平均色值
 * 使用 Canvas API 遍历像素并计算 RGB 平均值
 */
export async function getImageAverageColor(
  imageUrl: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        // 创建 canvas 元素
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        if (!ctx) {
          reject(new Error("Failed to get canvas context"));
          return;
        }

        // 设置 canvas 尺寸为图片尺寸
        canvas.width = img.width;
        canvas.height = img.height;

        // 绘制图片到 canvas
        ctx.drawImage(img, 0, 0);

        // 获取图片数据
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        // 计算所有像素的 RGB 平均值
        let r = 0;
        let g = 0;
        let b = 0;
        let pixelCount = 0;

        // 遍历所有像素（可以采样以提高性能，但这里遍历全部像素）
        for (let i = 0; i < data.length; i += 4) {
          r += data[i]; // Red
          g += data[i + 1]; // Green
          b += data[i + 2]; // Blue
          pixelCount++;
        }

        // 计算平均值
        const avgR = Math.round(r / pixelCount);
        const avgG = Math.round(g / pixelCount);
        const avgB = Math.round(b / pixelCount);

        // 转换为十六进制颜色值
        const hexColor = `#${avgR.toString(16).padStart(2, "0")}${avgG
          .toString(16)
          .padStart(2, "0")}${avgB.toString(16).padStart(2, "0")}`;

        resolve(hexColor);
      } catch (error) {
        reject(error);
      }
    };

    img.onerror = () => {
      reject(new Error("Failed to load image"));
    };

    img.src = imageUrl;
  });
}

