import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = process.env.PORT || 3001;
  await app.listen(port, '0.0.0.0');
  console.log(`SuraTransit API jalan di http://0.0.0.0:${port}`);
}
bootstrap();