# PRAXIS — MES + Gêmeo Digital 3D Sob Demanda + Visão Computacional

Sistema **MES (Manufacturing Execution System)** com **Gêmeo Digital 3D sob demanda** e **validação por Visão Computacional** desenvolvido para a fábrica fictícia **Viraldi Estamparia**.

Execução **100% nativa no Windows via VS Code (sem Docker obrigatório)** e **sem Godot/Unity/Visual Studio**.

---

## 1. Arquitetura (ISA-95 / IEC 62443)

- **Zona 3 (IT — Nível 3): `mes-core-python/`** — FastAPI + SQLite (`WAL`) + Cockpit Industrial Dark Mode (toggle Light Mode persistido em `localStorage`).
  - Terminal de login e página `/local-admin` com estética de sala de controle IEC 62443.
  - Medidores radiais SVG animados de OEE, Disponibilidade, Performance e Qualidade, preview de parâmetros de receita, filtro de OPs, **seletor compacto de peças (`<select>`) com filtro `Todas / OK / NOK`** e **Linha do Tempo Visual de Genealogia** (com opção de inspecionar o JSON bruto).
  - Login com cookie `HttpOnly` e cadastro local-only bloqueado externamente (`127.0.0.1` / `::1` sem `CF-Connecting-IP` / `X-Forwarded-For`).
  - Publica `STATE` e `DCMD`; consome `NBIRTH`/`NDEATH`/`DBIRTH`/`DDEATH`/`DDATA`.
- **Zona 2 (DMZ Local): `mosquitto/`** — Eclipse Mosquitto na porta `1884` com autenticação obrigatória e `acl.conf` estrita.
- **Zona 1 (OT Local — Nível 0/1/2):**
  - **`ot-engine-csharp/`** — Motor OT Headless em C# (.NET 8) + `MQTTnet`. Roda os 3 processos (`FURACAO`, `USINAGEM`, `ESTAMPAGEM`) em paralelo a 20 Hz via `PeriodicTimer`, com simulação de micro-paradas (`MICRO_STOP`) por ativo. Expõe WebSocket local em `ws://127.0.0.1:5050/ws/twin`.
  - **`vision-service-python/`** — FastAPI + `opencv-python-headless` (100% CPU) na porta `8002`. Endpoint `POST /inspect` para validação geométrica em `< 100 ms`.
  - **`twin-3d-web/`** — TypeScript + Three.js + Vite com Painel Standby sem flicker (2 Hz), **1 único contexto WebGL ativo por vez** (`dispose()` completo ao sair), iluminação PBR (`RoomEnvironment` + sombras suaves), **4 ativos industriais 3D de alta densidade** (`conveyor_01`, `cnc_01`, `press_01`, `robot_01` com câmera lateral POV e 6 eixos separados), **15 variações de peças 3D**, barra de pipeline (`IDLE → LOAD → PROCESS → UNLOAD → SCAN`), dock de 4 câmeras com atalhos (`1`–`4` e `ESC`), contador de FPS, **HUD lateral retrátil** e **overlay óptico exclusivo da Cam 4**.

**Regra de separação de dados:** cinemática de 20 Hz trafega apenas no WebSocket local. Para o MES/SQLite sobem apenas eventos de negócio (transições PackML, etapas, laudo de visão e genealogia por `serial_number`).

---

## 2. Portas Padrão

| Serviço | Endereço / Porta |
| :--- | :--- |
| Eclipse Mosquitto | `127.0.0.1:1884` |
| MES Core (FastAPI) | `http://127.0.0.1:8000` |
| Motor OT (WebSocket) | `ws://127.0.0.1:5050/ws/twin` |
| Serviço de Visão (OpenCV) | `http://127.0.0.1:8002` |
| Viewport 3D (Vite) | `http://127.0.0.1:5173` |

---

## 3. Pré-requisitos no Windows

```powershell
# Eclipse Mosquitto
winget install EclipseFoundation.Mosquitto

# .NET 8 SDK
winget install Microsoft.DotNet.SDK.8

# Python 3.11+ (confirme com python --version)
```

---

## 4. Configuração Inicial (primeira vez)

Na raiz do repositório (`PRAXIS`):

1. Copie o template `.env.example` para `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Edite o `.env` e defina suas senhas reais para `MQTT_MES_PASS` e `MQTT_OT_PASS` (não altere o `.env.example`).
3. Gere o arquivo `mosquitto/config/passwd`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\mosquitto\setup_passwd.ps1
   ```
4. Instale as dependências Python do MES e da Visão:
   ```powershell
   python -m pip install -r mes-core-python/requirements.txt
   python -m pip install -r vision-service-python/requirements.txt
   ```

---

## 5. Como Rodar o Projeto (Passo a Passo)

### Opção rápida (1 comando)
```powershell
powershell -ExecutionPolicy Bypass -File .\start_local.ps1
```
Para encerrar todos os serviços:
```powershell
powershell -ExecutionPolicy Bypass -File .\stop_local.ps1
```

### Opção manual (5 terminais no VS Code)
Abra terminais separados no VS Code (a partir da raiz `PRAXIS`):

### Terminal 1 — Broker Mosquitto (porta `1884`)
```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto/config/mosquitto.conf -v
```

### Terminal 2 — Motor OT Headless (C# .NET 8, porta `5050`)
```powershell
cd ot-engine-csharp
dotnet run
```
Saída esperada: conectado ao Mosquitto `127.0.0.1:1884`, `NBIRTH`/`DBIRTH` publicados para `press_01`, `cnc_01`, `conveyor_01`, `robot_01` e escutando em `http://127.0.0.1:5050`.

### Terminal 3 — MES Core (FastAPI, porta `8000`)
```powershell
cd mes-core-python
uvicorn app:app --host 127.0.0.1 --port 8000 --reload
```
- **Criar primeiro usuário (local-only):** `http://127.0.0.1:8000/local-admin`
- **Dashboard / Login:** `http://127.0.0.1:8000`

### Terminal 4 — Serviço de Visão Computacional (OpenCV, porta `8002`)
```powershell
cd vision-service-python
uvicorn vision_api:app --host 127.0.0.1 --port 8002
```

### Terminal 5 — Digital Twin 3D Sob Demanda (Vite + Three.js, porta `5173`)
```powershell
cd twin-3d-web
npm.cmd run dev
```
- **Tela Standby / Viewport 3D:** `http://127.0.0.1:5173` (use `npm.cmd` se a política do PowerShell bloquear `npm.ps1`).

---

## 6. Testes de Validação

### Testar bloqueio externo de `/local-admin` (deve retornar `403 Forbidden`)
```powershell
curl.exe -i -H "CF-Connecting-IP: 203.0.113.10" http://127.0.0.1:8000/local-admin
```

### Testar OP via CLI (sem o MES)
```powershell
& "C:\Program Files\mosquitto\mosquitto_pub.exe" -h 127.0.0.1 -p 1884 -u praxis_mes -P "<SUA_SENHA>" -t "spBv1.0/viraldi_estamparia/DCMD/praxis_cell_01/controller" -m '{"work_order_id":"OP-0001","recipe_id":"REC-FUR-01","process_type":"FURACAO","target_qty":3,"fault_rate":0.0}'
```

### Testar Visão Computacional (OpenCV em CPU)
Com o Terminal 4 rodando:
```powershell
python vision-service-python/test_vision.py
```

---

## 7. Troubleshooting

- **`running scripts is disabled on this system` ao rodar `.ps1`:**
  Use `powershell -ExecutionPolicy Bypass -File .\mosquitto\setup_passwd.ps1` (libera apenas para esse comando).
- **`Usuário ou senha inválidos` ao abrir `http://127.0.0.1:8000`:**
  A rota `/` é apenas **login**. Crie o primeiro usuário em `http://127.0.0.1:8000/local-admin`.
- **`ModuleNotFoundError: No module named 'cv2'` (ou `fastapi`, `paho`):**
  Instale usando o mesmo Python que executa o script:
  `python -m pip install -r vision-service-python/requirements.txt`
- **`No .NET SDKs were found` ou `dotnet` não reconhecido:**
  Instale com `winget install Microsoft.DotNet.SDK.8` e **feche/reabra** o terminal do VS Code para atualizar o `PATH`.
- **`Cannot find path ... ot-engine-csharp\ot-engine-csharp`:**
  Você já está dentro da pasta `ot-engine-csharp`; rode apenas `dotnet run`.
- **Bolinha do MES vermelha / ativos `OFFLINE`:**
  Verifique se o Mosquitto (porta `1884`) e o Motor OT (C#) estão rodando e se as senhas do `.env` batem com `mosquitto/config/passwd`.
- **Interface antiga aparecendo após atualização de CSS/JS no navegador:**
  Pressione `Ctrl + F5` (hard reload) em `http://127.0.0.1:8000` e `http://127.0.0.1:5173` para limpar o cache estático do navegador.
- **Miniatura da Cam 4 no HUD 3D exibindo `SYNTHETIC_FALLBACK` em vez de `REAL_OPENCV`:**
  Certifique-se de que o **Serviço de Visão (`vision_api.py` na porta `8002`)** está aberto; sem ele, o HUD continua mostrando o frame capturado pela Cam 4, mas o Motor C# assume o fallback determinístico em 500 ms para não travar a OP.
- **Atalhos `1`–`4` ou `ESC` não trocam a câmera no Viewport 3D:**
  Clique uma vez dentro da janela do navegador (`http://127.0.0.1:5173`) com uma cena 3D aberta para garantir foco de teclado na aba.

---

## 8. Cálculo Oficial de OEE e Micro-paradas (MTBF Industrial)

O cálculo de OEE no MES (`mes-core-python/app.py`) **não utiliza valores fixos**: ele deriva diretamente dos eventos reais registrados em `execution_events` e `serial_units`.

$$\text{OEE} = \text{Disponibilidade} \times \text{Performance} \times \text{Qualidade}$$

- **Disponibilidade:** `(ativos_online / total_ativos) × (run_ms / (run_ms + downtime_ms))`, onde `downtime_ms` é a soma dos eventos `MICRO_STOP`.
- **Performance:** `min(1.0, ideal_ms / run_ms)`, comparando os tempos nominais (`LOAD: 1000 ms`, `UNLOAD: 1000 ms`, `PROCESS_FURACAO: 3000 ms`, `PROCESS_USINAGEM: 3200 ms`, `PROCESS_ESTAMPAGEM: 2400 ms`) com o tempo real (sujeito a jitter natural de `-2%` a `+14%`).
- **Qualidade:** `ok_qty / produced_qty`.

### Tabela de Micro-paradas (`ot-engine-csharp/Simulation/CellSimulator.cs`)

| Ativo | Equipamento | MTBF Real (Ref.) | Chance / etapa | Duração simulada | Causas típicas registradas |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `press_01` | Prensa Estampadeira | 500–2.000 h | `5.5%` | `1.2 – 2.8 s` | Queda pressão hidráulica, sensor matriz, emperro chapa |
| `cnc_01` | Centro CNC | 1.000–3.000 h | `3.5%` | `1.0 – 2.2 s` | Troca ferramenta lenta, sobrecarga spindle, refrigerante |
| `conveyor_01` | Esteira + Scanner | 2.000–5.000 h | `2.5%` | `0.8 – 1.8 s` | Travamento no sensor, deslizamento de correia |
| `robot_01` | Braço Robótico 6 Eixos | 8.000–15.000 h | `1.0%` | `0.6 – 1.4 s` | Interlock zona segurança, falha sinal da garra |

---

## 9. Modelos 3D, Peças, Defeitos e Visão Computacional

### Ativos Industriais 3D (`twin-3d-web/src/scene/assets/`)
- **`conveyor_01` (`ConveyorBuilder.ts`):** cintas superior/curvas/retorno separadas com *bump map* antiderrapante, roletes e tambores separados, chassi T-slot, 3 cavaletes telescópicos com mãos-francesas, motoredutor trifásico inferior (*underslung*) com correia e carenagem NR-12, botoeira VFD com E-Stop, pórtico óptico Cam 4 e adesivos (`NÃO SUBA NA ESTEIRA`, `PARTES MÓVEIS`, `380V~`).
- **`cnc_01` (`CncLatheBuilder.ts` — `VIRALDI-TECH VTX-450MT`):** carcaça bicolor com porta frontal deslizante separada (`cnc_sliding_door`), visor rotativo (*spin window*), placa de 3 castanhas, contraponto, **roleta revólver BMT de 8 posições com 8 ferramentas únicas** (broca TiAlN, fresa 4 cortes, faceador, OD, mandrilador, sangrador, macho e probe estilo Renishaw), console IHM com tela DRO/G-Code, servo-motor Z e manifold pneumático FRL no teto.
- **`press_01` (`StampingPressBuilder.ts` — `VIRALDI-PRESS HP-450H`):** estrutura H-Frame de 4 colunas cromadas, **mesma posição de peça `(0, 0.88, 0)` e abertura lateral do CNC**, porta deslizante separada (`press_sliding_door`), bolster T-slot com grampos QDC, martelo amarelo `450 kN`, unidade hidráulica (HPU) no topo com acumuladores de nitrogênio e mangueiras, cortina de luz óptica NR-12 e painel IHM.
- **`robot_01` (`RobotArmBuilder.ts` — `VIRALDI VR-2600HD`):** robô pesado de 6 eixos (`j1`–`j6` separados) inspirado em KUKA KR QUANTEC / ABB IRB 6700, alcance de `2.65 m`, tomadas Harting, contrapeso hidropneumático, *dress pack* externo, garra paralela estilo Schunk PGN-plus com mandíbulas separadas e **câmera física lateral POV (`Cam 3`)** enquadrando o próprio braço e a garra.

### Peças 3D e Catálogo de Defeitos (`WorkpieceModelsBuilder.ts`)
Cada processo possui **5 modelos metálicos distintos** (`RAW`, `MACHINED_OK` + 3 defeitos físicos reais — sem pintura ou anéis vermelhos):

| Processo | Peça Base (`RAW`) | Peça Conforme (`MACHINED_OK`) | Defeitos Simulados (`DEFECT_*`) |
| :--- | :--- | :--- | :--- |
| **`FURACAO`** | Tampa de mancal de motor maciça (sem furos) | Furo central passante + 4 orelhas chanfradas + 2 furos M8 | `FURO_INCOMPLETO` (orelha sem furo / micro-furo), `FURO_DESALINHADO` (padrão deslocado), `FURO_ALARGADO` (diâmetro esgarçado) |
| **`USINAGEM`** | Base octogonal pronta + bloco bruto escuro intacto | Rotor/cubo polido com 8 aletas e coroa castelada de 8 dentes | `USINAGEM_INCOMPLETA` (paredão bruto remanescente), `ACABAMENTO_IRREGULAR` (dentes quebrados e rasgo), `DIAMETRO_FORA_TOLERANCIA` (perfil quadrado/excêntrico) |
| **`ESTAMPAGEM`** | Chapa metálica plana laminada a frio | Bandeja embutida simétrica com 3 nervuras de rigidez | `DOBRA_ASSIMETRICA` (uma aba dobrada e outra plana/torta), `REBARBA_ESTAMPAGEM` (dobra rasa e bordas onduladas), `PECA_AMASSADA` (canto rasgado e amassado) |

### Como Funciona a Detecção por Visão Computacional
1. **Captura Real (`ScannerCapture.ts`):** quando a peça estaciona sob a **Cam 4 (`x = 1.55`)** na etapa `SCAN`, o Three.js renderiza um frame `320×240` em um `WebGLRenderTarget`, converte para PNG Base64 e envia para `POST http://127.0.0.1:8002/inspect`.
2. **Análise OpenCV em CPU (`vision_api.py`):** segmenta o contorno da peça metálica (`part_bbox`) sobre a correia escura, mede densidade de bordas (`Canny`) e classifica a peça (com suporte ao modo puro `HoughCircles`/contornos para `test_vision.py`). Em defeitos, calcula a sub-região exata (`defect_bbox`) da anomalia.
3. **Overlay Óptico da Cam 4 (`ScannerVisionOverlay.ts`):** quando o usuário está com a cena aberta, o ciclo `SCAN` dura `~2.2 s`:
   - Exibe o quadrado azul-ciano `ROI-01` com varredura a laser sobre a peça.
   - Se **OK**, a tela **pisca em verde** (`APROVADA`) e envia o resultado `REAL_OPENCV` ao Motor OT.
   - Se **NOK**, a tela **pisca em vermelho** e destaca um **segundo quadrado vermelho pulsante** exatamente sobre a região defeituosa da peça.
4. **Modo Híbrido (Background):** se o Viewport 3D não estiver aberto naquele processo, o `VisionClient.cs` aplica `SYNTHETIC_FALLBACK` após `500 ms` para que nenhuma OP trave.

---

## 10. Exposição Externa Segura (Cloudflare Tunnel — Fase 5)

Antes de subir o túnel, crie os usuários localmente em `http://127.0.0.1:8000/local-admin`. Em seguida, exponha apenas o MES Core (`8000`):

```powershell
cloudflared tunnel --url http://127.0.0.1:8000
```

Requisições que chegam pelo túnel trazem o header `CF-Connecting-IP` e são **automaticamente bloqueadas (`403 Forbidden`)** em `/local-admin` e `/admin/register`.

---

## 11. Docker Compose (Opcional — Fase 6)

Para terceiros que prefiram Docker:
```bash
docker compose up -d
```
