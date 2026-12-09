# TRPG Archive

시놀로지 NAS(Docker)에서 가볍게 운영할 수 있는 **자가 호스팅 TRPG HTML 세션 로그 아카이브**입니다.

## 주요 기능

- **4종 HTML 로그 자동 파싱**
  - **Roll20 HTML** (연속 발화 화자 상속, 주사위·귓속말·묘사 구분, 대용량 지원)
  - **Foundry VTT HTML** (초상화, 화자/유저명, 타임스탬프, 판정·시스템 카드 보존)
  - **코코포리아 원본 HTML** (`ccfolia - logs`)
  - **코코포리아 후가공 HTML** (`<style>` 내 base64 아바타 자동 추출·중복 제거)
- **이미지 영구 로컬 저장 (기본 ON)**
  - 업로드 시 외부 이미지 URL 및 base64 아바타를 `data/assets/`에 해시 기반 중복 제거 저장하여 링크 만료/서버 종료에도 깨지지 않습니다.
  - 깨진 화자 이미지는 관리 페이지의 **화자 아바타 교체**에서 새 URL(자동 로컬 캐시)이나 파일로 캠페인 전체/단일 에피소드에 일괄 반영할 수 있습니다.
- **대용량 로그 일차별 분할 도구**
  - 30MB+ Roll20 통합 로그를 감지된 일차/장면 마커(`0일차`, `1일차`, `2일차`…) 기준으로 관리 페이지에서 바로 여러 에피소드로 분할할 수 있습니다.
- **Discord OAuth2 로그인 & 세밀한 공개 범위 제어**
  - `전체 공개` / `링크 공개` / `지정 Discord 계정만` / `비공개(관리자만)`
  - 캠페인 기본 설정 + 에피소드별 개별 덮어쓰기 지원
- **다크 모드 기본 + 라이트 모드 토글** & **한국어 부분 일치 전문 검색** (SQLite FTS5 trigram)

---

## 1. 로컬에서 바로 실행해 보기

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3000` 접속 후 우측 상단의 **로컬 관리자** 버튼(`.env.local`의 `ALLOW_DEV_LOGIN="true"`)으로 관리 기능을 바로 시험해 볼 수 있습니다.

---

## 2. Discord OAuth2 앱 만들기 (시놀로지 배포 전 필수)

1. [Discord Developer Portal](https://discord.com/developers/applications)에서 **New Application** 생성
2. 좌측 **OAuth2** 메뉴에서 **Client ID**와 **Client Secret** 복사
3. **Redirects**에 아래 주소 추가:
   - `https://내도메인/api/auth/callback/discord`
   - (로컬 테스트도 하려면 `http://localhost:3000/api/auth/callback/discord` 추가)
4. 디스코드 앱 설정 > 고급 > **개발자 모드** ON → 본인 프로필 우클릭 → **사용자 ID 복사** (관리자 ID로 사용)

---

## 3. 시놀로지 NAS (Container Manager) 배포 방법

1. 시놀로지 공유 폴더에 프로젝트 폴더 업로드 (예: `/volume1/docker/trpg-archive`)
2. `.env.example`을 복사해 같은 위치에 `.env` 파일 생성 후 값 입력:
   ```env
   NEXT_PUBLIC_SITE_NAME="내 TRPG 아카이브"
   APP_URL="https://archive.내도메인.com"
   AUTH_SECRET="랜덤한_32자_이상의_비밀키"
   DISCORD_CLIENT_ID="발급받은_클라이언트_ID"
   DISCORD_CLIENT_SECRET="발급받은_클라이언트_시크릿"
   ADMIN_DISCORD_IDS="본인_디스코드_유저_ID"
   ```
3. 시놀로지 **Container Manager** → **프로젝트** → **생성** → 경로를 `/volume1/docker/trpg-archive`로 지정 → 기존 `docker-compose.yml` 사용하여 빌드 및 실행
4. **역방향 프록시 & HTTPS 연결**:
   - `제어판 > 로그인 포털 > 고급 > 역방향 프록시 > 생성`
   - 소스: HTTPS / 호스트 이름 `archive.내도메인.com` / 포트 `443`
   - 대상: HTTP / 호스트 이름 `localhost` / 포트 `3000`
   - *(팁: 30MB 이상 대용량 HTML 업로드 시 Nginx 프록시 제한에 걸리지 않도록 필요 시 사용자 지정 헤더 또는 대용량 업로드 제한을 여유 있게 설정하세요.)*
   - `제어판 > 보안 > 인증서`에서 Let's Encrypt 무료 SSL 인증서 발급 및 연결

---

## 백업 방법

모든 데이터(SQLite DB, 로컬 저장된 모든 이미지/아바타, 원본 HTML)는 `data/` 폴더 한 곳에 모입니다. 시놀로지 Hyper Backup 등으로 `/volume1/docker/trpg-archive/data` 폴더만 백업하면 됩니다.

---

## 4. GitHub Push 자동 배포 (GHCR + Watchtower)

코드를 수정하고 `git push`만 하면 GitHub Actions가 Docker 이미지를 빌드하고, 시놀로지 NAS가 자동으로 최신 버전을 받아 재시작하도록 구성할 수 있습니다.

1. GitHub에 새 레포지토리(예: `trpg-archive`)를 만들고 푸시:
   ```bash
   git remote add origin https://github.com/<본인아이디>/trpg-archive.git
   git push -u origin main
   ```
2. GitHub 저장소 상단 **Actions** 탭에서 `Build & Push Docker Image (GHCR)` 완료 확인.
   - *(저장소가 Private인 경우, 우측 **Packages > trpg-archive > Package settings**에서 공개(Public)로 바꾸거나 NAS에서 `docker login ghcr.io`를 1회 실행하세요.)*
3. 시놀로지 NAS의 `/volume1/docker/trpg-archive/.env`에 아래 한 줄 추가:
   ```env
   GHCR_IMAGE="ghcr.io/<본인아이디소문자>/trpg-archive:latest"
   ```
4. NAS에 `docker-compose.ghcr.yml`을 올린 뒤 작업 스케줄러(또는 SSH)에서 **1회만** 실행:
   ```bash
   cd /volume1/docker/trpg-archive
   docker-compose -f docker-compose.ghcr.yml up -d
   ```
   - `WATCHTOWER_LABEL_ENABLE=true` 설정으로 `trpg-archive` 컨테이너만 5분 주기로 감시하며, Foundry VTT나 Cloudflared 등 다른 컨테이너는 건드리지 않습니다.
