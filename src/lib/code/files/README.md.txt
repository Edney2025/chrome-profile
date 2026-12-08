# Chrome Profile Manager

Gerenciador desktop de perfis do Google Chrome para Windows 11 64 bits.
Detecta automaticamente todos os perfis instalados, abre os sites escolhidos em
cada perfil e fecha apenas as janelas que ele mesmo iniciou.

## Requisitos

- Windows 11 64 bits
- Python 3.10 ou superior (marque "Add python.exe to PATH" na instalacao)
- Google Chrome instalado

## Instalacao

1. Extraia a pasta do projeto.
2. Clique duas vezes em `install.bat` (cria a pasta `.venv` e instala as dependencias).
3. Clique duas vezes em `run.bat` para abrir o programa.

## Gerar o executavel

1. Rode `build.bat`.
2. O arquivo final fica em `dist\ChromeProfileManager.exe`.

Para usar um icone proprio, coloque `assets\icon.ico` e acrescente ao comando do
`build.bat` o parametro `--icon assets\icon.ico`.

## Estrutura

```
main.py                  ponto de entrada
requirements.txt         dependencias
install.bat              instalacao das dependencias
run.bat                  executa o programa
build.bat                gera o executavel
app\paths.py             caminhos do Chrome e pastas do app
app\config.py            configuracoes em JSON
app\logger.py            log em arquivo
app\detector.py          deteccao automatica dos perfis
app\sites.py             cadastro de sites
app\launcher.py          abertura e fechamento de perfis
app\theme.py             tema escuro (QSS)
app\ui\widgets.py        cartoes, badges e avisos
app\ui\workers.py        threads de abertura e fechamento
app\ui\home_page.py      tela inicial com os perfis
app\ui\sites_page.py     tela de sites
app\ui\settings_page.py  tela de configuracoes
app\ui\logs_page.py      visualizador de log
app\ui\main_window.py    janela principal e menu lateral
```

## Onde ficam os dados do programa

```
%APPDATA%\ChromeProfileManager\config.json
%APPDATA%\ChromeProfileManager\sites.json
%APPDATA%\ChromeProfileManager\logs\app.log
```

Nada e gravado dentro da pasta do Chrome.

## Como a deteccao funciona

1. Localiza o `chrome.exe` nos caminhos padrao do Windows.
2. Le o arquivo `Local State` da pasta `User Data`.
3. Le a secao `profile.info_cache`, que guarda o nome de cada perfil.
4. Varre a pasta `User Data` em busca de `Default` e `Profile 1`, `Profile 2`...
5. Ordena os perfis pelo ultimo uso.

## Seguranca

- O programa nunca escreve, move ou apaga arquivos do Chrome.
- Nenhuma senha, cookie ou sessao e copiada ou exportada.
- Cada perfil usa a propria sessao original do Chrome.
- O fechamento atinge apenas os processos iniciados pelo gerenciador.
- Um perfil que ja esta aberto nao e aberto de novo (evita janelas duplicadas).
- Erros ficam registrados em log para consulta.

## Limitacao conhecida do Chrome

O Chrome usa um unico processo por instalacao. Se outro perfil ja estiver aberto
quando o gerenciador abrir um novo, o Chrome pode reaproveitar o processo
existente. Nesse caso, fechar um perfil encerra o processo que atende aquela
instalacao. O gerenciador so faz isso com perfis que ele mesmo abriu.

## Testes recomendados

- Detectar mais de 20 perfis e conferir os nomes.
- Abrir um perfil com 3 sites e verificar se as abas carregam logado.
- Abrir 5 perfis em sequencia e conferir o progresso.
- Fechar um perfil e confirmar que os outros continuam abertos.
- Fechar todos e conferir no Gerenciador de Tarefas.