// ═══════════════════════════════════════════════════════════════════════════
// packages/native/src/spout.rs
// Ponte Spout2 Zero-Copy (Windows DX11 Shared Texture) / Syphon (macOS)
// Implementação nativa em Rust puro compatível 100% com o protocolo Spout2
// (obs-spout2-plugin, Resolume, TouchDesigner, MadMapper) sem DLL externa!
// ═══════════════════════════════════════════════════════════════════════════
use std::collections::BTreeSet;

#[allow(dead_code)]
pub const SPOUT_MAX_SENDER_NAME_LEN: usize = 256;
#[allow(dead_code)]
pub const SPOUT_DEFAULT_MAX_SENDERS: usize = 64;
#[allow(dead_code)]
pub const DXGI_FORMAT_R8G8B8A8_UNORM_CODE: u32 = 28;
#[allow(dead_code)]
pub const DXGI_FORMAT_B8G8R8A8_UNORM_CODE: u32 = 87;

/// Estrutura binária exata de 280 bytes do protocolo Spout2 (`SpoutSenderNames.h`).
#[repr(C)]
#[derive(Debug, Clone, Copy)]
#[allow(dead_code)]
pub struct SharedTextureInfo {
    pub share_handle: u32,
    pub width: u32,
    pub height: u32,
    pub format: u32,
    pub usage: u32,
    pub description: [u8; SPOUT_MAX_SENDER_NAME_LEN],
    pub partner_id: u32,
}

#[allow(dead_code)]
impl SharedTextureInfo {
    pub fn new(share_handle: u32, width: u32, height: u32, format: u32, desc: &str) -> Self {
        let mut description = [0u8; SPOUT_MAX_SENDER_NAME_LEN];
        let bytes = desc.as_bytes();
        let copy_len = bytes.len().min(SPOUT_MAX_SENDER_NAME_LEN - 1);
        description[..copy_len].copy_from_slice(&bytes[..copy_len]);
        Self {
            share_handle,
            width,
            height,
            format,
            usage: 0,
            description,
            partner_id: 0,
        }
    }
}

/// Lê a lista de nomes de senders Spout2 de um buffer de memória compartilhada
/// (slots contíguos de 256 bytes terminados por `0x00`, exatamente como `readSenderSetFromBuffer`).
#[allow(dead_code)]
pub fn unpack_sender_names(buf: &[u8], max_senders: usize) -> BTreeSet<String> {
    let mut set = BTreeSet::new();
    let slots = (buf.len() / SPOUT_MAX_SENDER_NAME_LEN).min(max_senders);
    for i in 0..slots {
        let start = i * SPOUT_MAX_SENDER_NAME_LEN;
        let slot = &buf[start..start + SPOUT_MAX_SENDER_NAME_LEN];
        if slot[0] == 0 {
            break;
        }
        let end = slot.iter().position(|&b| b == 0).unwrap_or(SPOUT_MAX_SENDER_NAME_LEN);
        if let Ok(s) = std::str::from_utf8(&slot[..end]) {
            if !s.is_empty() {
                set.insert(s.to_string());
            }
        }
    }
    set
}

/// Grava a lista ordenada de senders Spout2 no buffer de memória compartilhada,
/// garantindo terminação nula no próximo slot (espelho de `writeBufferFromSenderSet`).
#[allow(dead_code)]
pub fn pack_sender_names(names: &BTreeSet<String>, buf: &mut [u8], max_senders: usize) {
    let slots = (buf.len() / SPOUT_MAX_SENDER_NAME_LEN).min(max_senders);
    let mut i = 0;
    for name in names {
        if i >= slots {
            break;
        }
        let start = i * SPOUT_MAX_SENDER_NAME_LEN;
        let slot = &mut buf[start..start + SPOUT_MAX_SENDER_NAME_LEN];
        slot.fill(0);
        let bytes = name.as_bytes();
        let copy_len = bytes.len().min(SPOUT_MAX_SENDER_NAME_LEN - 1);
        slot[..copy_len].copy_from_slice(&bytes[..copy_len]);
        i += 1;
    }
    if i < slots {
        buf[i * SPOUT_MAX_SENDER_NAME_LEN] = 0;
    }
}

/// Extrai um HANDLE Win32 (ponteiro 64-bit ou 32-bit little-endian) de um Node.js Buffer.
#[allow(dead_code)]
pub fn parse_raw_handle(bytes: &[u8]) -> Result<usize, String> {
    if bytes.len() >= 8 {
        let mut arr = [0u8; 8];
        arr.copy_from_slice(&bytes[..8]);
        let val = u64::from_le_bytes(arr) as usize;
        if val == 0 {
            return Err("Handle de textura compartilhada nulo (0)".to_string());
        }
        Ok(val)
    } else if bytes.len() >= 4 {
        let mut arr = [0u8; 4];
        arr.copy_from_slice(&bytes[..4]);
        let val = u32::from_le_bytes(arr) as usize;
        if val == 0 {
            return Err("Handle de textura compartilhada nulo (0)".to_string());
        }
        Ok(val)
    } else {
        Err(format!(
            "Buffer de handle inválido: {} bytes (esperado >= 4)",
            bytes.len()
        ))
    }
}

#[cfg(target_os = "windows")]
mod win_dx11 {
    use super::{
        pack_sender_names, parse_raw_handle, unpack_sender_names, SharedTextureInfo,
        SPOUT_DEFAULT_MAX_SENDERS, SPOUT_MAX_SENDER_NAME_LEN,
    };
    use std::ffi::{c_void, CString};
    use windows::core::{Interface, PCSTR};
    use windows::Win32::Foundation::{
        CloseHandle, HANDLE, HMODULE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
    };
    use windows::Win32::Graphics::Direct3D::{
        D3D_DRIVER_TYPE_HARDWARE, D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_11_1,
    };
    use windows::Win32::Graphics::Direct3D11::{
        D3D11CreateDevice, ID3D11Device, ID3D11Device1, ID3D11DeviceContext, ID3D11Resource,
        ID3D11Texture2D, D3D11_BIND_RENDER_TARGET, D3D11_BIND_SHADER_RESOURCE,
        D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_RESOURCE_MISC_SHARED, D3D11_SDK_VERSION,
        D3D11_TEXTURE2D_DESC, D3D11_USAGE_DEFAULT,
    };
    use windows::Win32::Graphics::Dxgi::Common::{
        DXGI_FORMAT, DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_SAMPLE_DESC,
    };
    use windows::Win32::Graphics::Dxgi::{IDXGIAdapter, IDXGIKeyedMutex, IDXGIResource};
    use windows::Win32::System::Memory::{
        CreateFileMappingA, MapViewOfFile, OpenFileMappingA, UnmapViewOfFile, FILE_MAP_ALL_ACCESS,
        MEMORY_MAPPED_VIEW_ADDRESS, PAGE_READWRITE,
    };
    use windows::Win32::System::Threading::{
        CreateMutexA, CreateSemaphoreA, ReleaseMutex, ReleaseSemaphore, WaitForSingleObject,
    };

    struct NamedSharedMem {
        map: HANDLE,
        view: MEMORY_MAPPED_VIEW_ADDRESS,
        mutex: HANDLE,
        size: usize,
    }

    impl NamedSharedMem {
        unsafe fn create_or_open(name: &str, size: usize) -> Result<Self, String> {
            let c_name = CString::new(name).map_err(|e| format!("Nome inválido: {}", e))?;
            let c_mutex =
                CString::new(format!("{}_mutex", name)).map_err(|e| format!("Mutex inválido: {}", e))?;

            let mutex = CreateMutexA(None, false, PCSTR(c_mutex.as_ptr() as *const u8))
                .map_err(|e| format!("CreateMutexA({}) falhou: {}", name, e))?;

            // Tenta abrir mapa existente primeiro (preserva tamanho criado por OBS/Resolume)
            let map = match OpenFileMappingA(
                FILE_MAP_ALL_ACCESS.0,
                false,
                PCSTR(c_name.as_ptr() as *const u8),
            ) {
                Ok(h) if !h.is_invalid() => h,
                _ => match CreateFileMappingA(
                    INVALID_HANDLE_VALUE,
                    None,
                    PAGE_READWRITE,
                    0,
                    size as u32,
                    PCSTR(c_name.as_ptr() as *const u8),
                ) {
                    Ok(h) if !h.is_invalid() => h,
                    Ok(_) => {
                        let _ = CloseHandle(mutex);
                        return Err(format!("CreateFileMappingA({}) retornou HANDLE inválido", name));
                    }
                    Err(e) => {
                        let _ = CloseHandle(mutex);
                        return Err(format!("CreateFileMappingA({}) falhou: {}", name, e));
                    }
                },
            };

            let view = MapViewOfFile(map, FILE_MAP_ALL_ACCESS, 0, 0, size);
            if view.Value.is_null() {
                let _ = CloseHandle(map);
                let _ = CloseHandle(mutex);
                return Err(format!("MapViewOfFile({}) retornou nulo", name));
            }

            Ok(Self {
                map,
                view,
                mutex,
                size,
            })
        }

        unsafe fn with_locked_slice<F, R>(&self, f: F) -> Result<R, String>
        where
            F: FnOnce(&mut [u8]) -> R,
        {
            let wait = WaitForSingleObject(self.mutex, 100);
            if wait != WAIT_OBJECT_0 {
                return Err("Timeout aguardando mutex de memória compartilhada Spout2".to_string());
            }
            let slice = std::slice::from_raw_parts_mut(self.view.Value as *mut u8, self.size);
            let res = f(slice);
            let _ = ReleaseMutex(self.mutex);
            Ok(res)
        }
    }

    impl Drop for NamedSharedMem {
        fn drop(&mut self) {
            unsafe {
                if !self.view.Value.is_null() {
                    let _ = UnmapViewOfFile(self.view);
                }
                if !self.map.is_invalid() {
                    let _ = CloseHandle(self.map);
                }
                if !self.mutex.is_invalid() {
                    let _ = CloseHandle(self.mutex);
                }
            }
        }
    }

    pub struct WinSpoutSender {
        device: ID3D11Device,
        device1: ID3D11Device1,
        context: ID3D11DeviceContext,
        output_tex: Option<ID3D11Texture2D>,
        output_share_handle: u32,
        width: u32,
        height: u32,
        format: DXGI_FORMAT,
        sender_name: String,
        info_mem: Option<NamedSharedMem>,
        access_mutex: HANDLE,
        count_sem: HANDLE,
        registered: bool,
    }

    // Exclusivamente acessado através do Mutex<VideoOutState> em lib.rs
    unsafe impl Send for WinSpoutSender {}

    impl WinSpoutSender {
        pub fn new(sender_name: &str) -> Result<Self, String> {
            unsafe {
                let feature_levels = [D3D_FEATURE_LEVEL_11_1, D3D_FEATURE_LEVEL_11_0];
                let mut device: Option<ID3D11Device> = None;
                let mut context: Option<ID3D11DeviceContext> = None;

                D3D11CreateDevice(
                    Option::<&IDXGIAdapter>::None,
                    D3D_DRIVER_TYPE_HARDWARE,
                    HMODULE::default(),
                    D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                    Some(&feature_levels),
                    D3D11_SDK_VERSION,
                    Some(&mut device),
                    None,
                    Some(&mut context),
                )
                .map_err(|e| format!("D3D11CreateDevice falhou: {}", e))?;

                let device = device.ok_or_else(|| "D3D11CreateDevice retornou device nulo".to_string())?;
                let context =
                    context.ok_or_else(|| "D3D11CreateDevice retornou context nulo".to_string())?;
                let device1: ID3D11Device1 = device
                    .cast()
                    .map_err(|e| format!("ID3D11Device1 não suportado nesta GPU: {}", e))?;

                let c_access = CString::new(format!("{}_SpoutAccessMutex", sender_name))
                    .map_err(|e| format!("Access mutex inválido: {}", e))?;
                let access_mutex =
                    CreateMutexA(None, false, PCSTR(c_access.as_ptr() as *const u8))
                        .unwrap_or_default();

                let c_sem = CString::new(format!("{}_Count_Semaphore", sender_name))
                    .map_err(|e| format!("Count semaphore inválido: {}", e))?;
                let count_sem = CreateSemaphoreA(
                    None,
                    1,
                    i32::MAX,
                    PCSTR(c_sem.as_ptr() as *const u8),
                )
                .unwrap_or_default();

                Ok(Self {
                    device,
                    device1,
                    context,
                    output_tex: None,
                    output_share_handle: 0,
                    width: 0,
                    height: 0,
                    format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    sender_name: sender_name.to_string(),
                    info_mem: None,
                    access_mutex,
                    count_sem,
                    registered: false,
                })
            }
        }

        pub fn ensure_output_texture(
            &mut self,
            width: u32,
            height: u32,
            format: DXGI_FORMAT,
        ) -> Result<(), String> {
            let safe_fmt = if format == DXGI_FORMAT_R8G8B8A8_UNORM {
                DXGI_FORMAT_R8G8B8A8_UNORM
            } else {
                DXGI_FORMAT_B8G8R8A8_UNORM
            };

            if self.output_tex.is_some()
                && self.width == width
                && self.height == height
                && self.format == safe_fmt
                && self.registered
            {
                return Ok(());
            }

            unsafe {
                let desc = D3D11_TEXTURE2D_DESC {
                    Width: width.max(16),
                    Height: height.max(16),
                    MipLevels: 1,
                    ArraySize: 1,
                    Format: safe_fmt,
                    SampleDesc: DXGI_SAMPLE_DESC {
                        Count: 1,
                        Quality: 0,
                    },
                    Usage: D3D11_USAGE_DEFAULT,
                    BindFlags: (D3D11_BIND_SHADER_RESOURCE.0 | D3D11_BIND_RENDER_TARGET.0) as u32,
                    CPUAccessFlags: 0,
                    MiscFlags: D3D11_RESOURCE_MISC_SHARED.0 as u32,
                };

                let mut tex: Option<ID3D11Texture2D> = None;
                self.device
                    .CreateTexture2D(&desc, None, Some(&mut tex))
                    .map_err(|e| format!("CreateTexture2D Spout falhou: {}", e))?;
                let tex = tex.ok_or_else(|| "CreateTexture2D retornou textura nula".to_string())?;

                let dxgi_res: IDXGIResource = tex
                    .cast()
                    .map_err(|e| format!("Cast para IDXGIResource falhou: {}", e))?;
                let shared_handle = dxgi_res
                    .GetSharedHandle()
                    .map_err(|e| format!("IDXGIResource::GetSharedHandle falhou: {}", e))?;

                let handle_u32 = (shared_handle.0 as usize) as u32;
                if handle_u32 == 0 {
                    return Err("GetSharedHandle retornou 0".to_string());
                }

                // Escreve SharedTextureInfo (280 bytes) na memória compartilhada "<SenderName>"
                let info = SharedTextureInfo::new(
                    handle_u32,
                    desc.Width,
                    desc.Height,
                    safe_fmt.0 as u32,
                    &format!("Maquinario Spout2 Zero-Copy ({}x{})", desc.Width, desc.Height),
                );
                let info_mem = NamedSharedMem::create_or_open(
                    &self.sender_name,
                    std::mem::size_of::<SharedTextureInfo>(),
                )?;
                info_mem.with_locked_slice(|slice| {
                    let src = std::slice::from_raw_parts(
                        (&info as *const SharedTextureInfo) as *const u8,
                        std::mem::size_of::<SharedTextureInfo>(),
                    );
                    slice[..src.len()].copy_from_slice(src);
                })?;

                // Registra em "SpoutSenderNames" e marca como ActiveSenderName
                self.register_in_global_list()?;

                self.output_tex = Some(tex);
                self.output_share_handle = handle_u32;
                self.width = desc.Width;
                self.height = desc.Height;
                self.format = safe_fmt;
                self.info_mem = Some(info_mem);
                self.registered = true;
            }
            Ok(())
        }

        unsafe fn register_in_global_list(&self) -> Result<(), String> {
            let map_size = SPOUT_DEFAULT_MAX_SENDERS * SPOUT_MAX_SENDER_NAME_LEN;
            let names_mem = NamedSharedMem::create_or_open("SpoutSenderNames", map_size)?;
            names_mem.with_locked_slice(|slice| {
                let mut set = unpack_sender_names(slice, SPOUT_DEFAULT_MAX_SENDERS);
                set.insert(self.sender_name.clone());
                pack_sender_names(&set, slice, SPOUT_DEFAULT_MAX_SENDERS);
            })?;

            // Define ActiveSenderName para receivers no modo "Any/Active Sender" conectarem na hora
            if let Ok(active_mem) =
                NamedSharedMem::create_or_open("ActiveSenderName", SPOUT_MAX_SENDER_NAME_LEN)
            {
                let _ = active_mem.with_locked_slice(|slice| {
                    slice.fill(0);
                    let bytes = self.sender_name.as_bytes();
                    let n = bytes.len().min(SPOUT_MAX_SENDER_NAME_LEN - 1);
                    slice[..n].copy_from_slice(&bytes[..n]);
                });
            }
            Ok(())
        }

        unsafe fn unregister_from_global_list(&mut self) {
            if !self.registered {
                return;
            }
            self.registered = false;
            let map_size = SPOUT_DEFAULT_MAX_SENDERS * SPOUT_MAX_SENDER_NAME_LEN;
            if let Ok(names_mem) = NamedSharedMem::create_or_open("SpoutSenderNames", map_size) {
                let _ = names_mem.with_locked_slice(|slice| {
                    let mut set = unpack_sender_names(slice, SPOUT_DEFAULT_MAX_SENDERS);
                    set.remove(&self.sender_name);
                    pack_sender_names(&set, slice, SPOUT_DEFAULT_MAX_SENDERS);
                });
            }
        }

        /// Recebe o NT HANDLE DX11 vindo do Electron (`useSharedTexture: true`), abre direto na VRAM
        /// via `OpenSharedResource1` e copia GPU->GPU (`CopyResource`) para a textura Spout2!
        pub fn publish_shared_handle(
            &mut self,
            handle_bytes: &[u8],
            fallback_w: u32,
            fallback_h: u32,
        ) -> Result<(u32, u32), String> {
            let raw = parse_raw_handle(handle_bytes)?;
            let in_handle = HANDLE(raw as *mut c_void);

            unsafe {
                // Electron 33 Chromium usa NT Handle (OpenSharedResource1); fallback para legacy handle
                let src_tex: ID3D11Texture2D = match self.device1.OpenSharedResource1(in_handle) {
                    Ok(t) => t,
                    Err(nt_err) => {
                        let mut legacy: Option<ID3D11Texture2D> = None;
                        self.device
                            .OpenSharedResource(in_handle, &mut legacy)
                            .map_err(|leg_err| {
                                format!(
                                    "OpenSharedResource1 ({}) e OpenSharedResource ({}) falharam",
                                    nt_err, leg_err
                                )
                            })?;
                        legacy.ok_or_else(|| "Textura compartilhada legada nula".to_string())?
                    }
                };

                let mut src_desc = D3D11_TEXTURE2D_DESC::default();
                src_tex.GetDesc(&mut src_desc);
                let w = if src_desc.Width > 0 { src_desc.Width } else { fallback_w };
                let h = if src_desc.Height > 0 { src_desc.Height } else { fallback_h };

                self.ensure_output_texture(w, h, src_desc.Format)?;
                let dst_tex = self
                    .output_tex
                    .as_ref()
                    .ok_or_else(|| "Textura de saída Spout não inicializada".to_string())?;

                let dst_res: ID3D11Resource = dst_tex
                    .cast()
                    .map_err(|e| format!("Cast dst ID3D11Resource falhou: {}", e))?;
                let src_res: ID3D11Resource = src_tex
                    .cast()
                    .map_err(|e| format!("Cast src ID3D11Resource falhou: {}", e))?;

                // Se a textura de entrada tiver KeyedMutex, sincroniza antes do CopyResource
                let keyed_mutex: Option<IDXGIKeyedMutex> = src_tex.cast().ok();
                let mut keyed_acquired = false;
                if let Some(ref km) = keyed_mutex {
                    if km.AcquireSync(0, 10).is_ok() {
                        keyed_acquired = true;
                    }
                }

                // Sincroniza com OBS / Resolume via "<SenderName>_SpoutAccessMutex"
                let access_locked = !self.access_mutex.is_invalid()
                    && WaitForSingleObject(self.access_mutex, 10) == WAIT_OBJECT_0;

                self.context.CopyResource(&dst_res, &src_res);
                self.context.Flush();

                if access_locked {
                    let _ = ReleaseMutex(self.access_mutex);
                }
                if keyed_acquired {
                    if let Some(ref km) = keyed_mutex {
                        let _ = km.ReleaseSync(0);
                    }
                }

                // Notifica novo frame via "<SenderName>_Count_Semaphore" (SpoutFrameCount::SetNewFrame)
                if !self.count_sem.is_invalid()
                    && WaitForSingleObject(self.count_sem, 0) == WAIT_OBJECT_0
                {
                    let _ = ReleaseSemaphore(self.count_sem, 2, None);
                }

                Ok((w, h))
            }
        }
    }

    impl Drop for WinSpoutSender {
        fn drop(&mut self) {
            unsafe {
                self.unregister_from_global_list();
                self.output_tex = None;
                self.info_mem = None;
                if !self.access_mutex.is_invalid() {
                    let _ = CloseHandle(self.access_mutex);
                }
                if !self.count_sem.is_invalid() {
                    let _ = CloseHandle(self.count_sem);
                }
            }
        }
    }
}

pub struct VideoOutState {
    pub enabled: bool,
    pub backend: String,
    pub sender_name: String,
    pub width: u32,
    pub height: u32,
    pub frames_published: u64,
    pub supported: bool,
    pub zero_copy: bool,
    pub last_error: Option<String>,
    #[cfg(target_os = "windows")]
    win_sender: Option<win_dx11::WinSpoutSender>,
}

impl Default for VideoOutState {
    fn default() -> Self {
        let (backend, supported, zero_copy) = if cfg!(target_os = "windows") {
            ("spout2-dx11-zerocopy".to_string(), true, true)
        } else if cfg!(target_os = "macos") {
            ("syphon-metal-stub".to_string(), false, false)
        } else {
            ("linux-unsupported".to_string(), false, false)
        };
        Self {
            enabled: false,
            backend,
            sender_name: "Maquinario PGM".to_string(),
            width: 1280,
            height: 720,
            frames_published: 0,
            supported,
            zero_copy,
            last_error: None,
            #[cfg(target_os = "windows")]
            win_sender: None,
        }
    }
}

impl VideoOutState {
    pub fn configure(
        &mut self,
        enabled: bool,
        sender_name: Option<String>,
        width: Option<u32>,
        height: Option<u32>,
    ) -> bool {
        let mut name_changed = false;
        if let Some(name) = sender_name {
            let trimmed = name.trim();
            if !trimmed.is_empty() && trimmed != self.sender_name {
                self.sender_name = trimmed.to_string();
                name_changed = true;
            }
        }
        if let Some(w) = width {
            if w >= 64 && w <= 7680 {
                self.width = w;
            }
        }
        if let Some(h) = height {
            if h >= 64 && h <= 4320 {
                self.height = h;
            }
        }

        if !enabled || !self.supported {
            self.stop();
            if enabled && !self.supported {
                self.last_error = Some(format!(
                    "Spout2 DirectX 11 zero-copy é exclusivo do Windows (backend atual: {})",
                    self.backend
                ));
            }
            return false;
        }

        #[cfg(target_os = "windows")]
        {
            if name_changed {
                self.win_sender = None;
            }
            if self.win_sender.is_none() {
                match win_dx11::WinSpoutSender::new(&self.sender_name) {
                    Ok(mut sender) => {
                        if let Err(e) = sender.ensure_output_texture(
                            self.width,
                            self.height,
                            windows::Win32::Graphics::Dxgi::Common::DXGI_FORMAT_B8G8R8A8_UNORM,
                        ) {
                            self.last_error = Some(e);
                            self.enabled = false;
                            return false;
                        }
                        self.win_sender = Some(sender);
                        self.last_error = None;
                    }
                    Err(e) => {
                        self.last_error = Some(e);
                        self.enabled = false;
                        return false;
                    }
                }
            }
            self.enabled = true;
            self.enabled
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = name_changed;
            self.enabled = false;
            false
        }
    }

    pub fn publish_shared_handle(
        &mut self,
        handle_bytes: &[u8],
        width: u32,
        height: u32,
    ) -> Result<u64, String> {
        if !self.enabled {
            return Ok(self.frames_published);
        }

        #[cfg(target_os = "windows")]
        {
            let sender = self
                .win_sender
                .as_mut()
                .ok_or_else(|| "Sender Spout2 DX11 não está inicializado".to_string())?;
            match sender.publish_shared_handle(handle_bytes, width, height) {
                Ok((actual_w, actual_h)) => {
                    self.width = actual_w;
                    self.height = actual_h;
                    self.frames_published += 1;
                    self.last_error = None;
                    Ok(self.frames_published)
                }
                Err(e) => {
                    self.last_error = Some(e.clone());
                    Err(e)
                }
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = (handle_bytes, width, height);
            Err("Spout2 zero-copy só está disponível no Windows DX11".to_string())
        }
    }

    pub fn stop(&mut self) {
        self.enabled = false;
        self.frames_published = 0;
        self.last_error = None;
        #[cfg(target_os = "windows")]
        {
            self.win_sender = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_texture_info_is_exact_280_bytes() {
        assert_eq!(std::mem::size_of::<SharedTextureInfo>(), 280);
        let info = SharedTextureInfo::new(
            0x1234ABCD,
            1920,
            1080,
            DXGI_FORMAT_B8G8R8A8_UNORM_CODE,
            "Maquinario PGM",
        );
        assert_eq!(info.share_handle, 0x1234ABCD);
        assert_eq!(info.width, 1920);
        assert_eq!(info.height, 1080);
        assert_eq!(info.format, 87);
        assert_eq!(&info.description[..14], b"Maquinario PGM");
        assert_eq!(info.description[14], 0);
    }

    #[test]
    fn sender_names_pack_and_unpack_contiguously() {
        let mut buf = vec![0u8; SPOUT_DEFAULT_MAX_SENDERS * SPOUT_MAX_SENDER_NAME_LEN];
        let mut names = BTreeSet::new();
        names.insert("OBS Studio".to_string());
        names.insert("Maquinario PGM".to_string());
        names.insert("Resolume Arena".to_string());
        pack_sender_names(&names, &mut buf, SPOUT_DEFAULT_MAX_SENDERS);

        let unpacked = unpack_sender_names(&buf, SPOUT_DEFAULT_MAX_SENDERS);
        assert_eq!(unpacked, names);

        // Remove middle sender and verify remaining stay contiguous (no early null break)
        let mut reduced = unpacked;
        reduced.remove("OBS Studio");
        pack_sender_names(&reduced, &mut buf, SPOUT_DEFAULT_MAX_SENDERS);
        let after = unpack_sender_names(&buf, SPOUT_DEFAULT_MAX_SENDERS);
        assert_eq!(after.len(), 2);
        assert!(after.contains("Maquinario PGM"));
        assert!(after.contains("Resolume Arena"));
    }

    #[test]
    fn parses_64bit_and_32bit_handles_safely() {
        let h64: u64 = 0x0000_0000_4000_1A2B;
        assert_eq!(parse_raw_handle(&h64.to_le_bytes()).unwrap(), h64 as usize);
        let h32: u32 = 0x4000_1A2B;
        assert_eq!(parse_raw_handle(&h32.to_le_bytes()).unwrap(), h32 as usize);
        assert!(parse_raw_handle(&0u64.to_le_bytes()).is_err());
        assert!(parse_raw_handle(&[1, 2]).is_err());
    }

    #[test]
    fn configures_sender_name_safely() {
        let mut st = VideoOutState::default();
        st.configure(true, Some("Maquinario Show".to_string()), Some(1920), Some(1080));
        assert_eq!(st.sender_name, "Maquinario Show");
        assert_eq!(st.width, 1920);
        assert_eq!(st.height, 1080);
        assert_eq!(st.enabled, st.supported);
    }
}
