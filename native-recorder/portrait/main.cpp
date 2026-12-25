#include <windows.h>
#include <dxgi.h>
#include <wrl/client.h>
#include <onnxruntime_cxx_api.h>
#include <io.h>
#include <fcntl.h>
#include <cstdio>
#include <cmath>
#include <algorithm>
#include <array>
#include <vector>
#include <string>

using Microsoft::WRL::ComPtr;
using EnableDml = OrtStatus* (ORT_API_CALL *)(OrtSessionOptions*,int);
int wmain(int argc,wchar_t** argv) try {
    // CPU is only used by the build-time model verification.
    bool verify = argc==2 && std::wstring(argv[1])==L"--verify";
    _setmode(_fileno(stdin),_O_BINARY);
    _setmode(_fileno(stdout),_O_BINARY);
    Ort::Env env(ORT_LOGGING_LEVEL_ERROR,"portrait");
    Ort::SessionOptions options;
    options.SetIntraOpNumThreads(1);
    options.DisableMemPattern();
    options.SetExecutionMode(ExecutionMode::ORT_SEQUENTIAL);
    if(!GetProcAddress(GetModuleHandleW(L"onnxruntime.dll"),"OrtSessionOptionsAppendExecutionProvider_DML")){
        fprintf(stderr,"Missing DirectML provider export");return 3;
    }
    if(!verify){
        ComPtr<IDXGIFactory1> factory;
        if(FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&factory))))return 2;
        auto enable=reinterpret_cast<EnableDml>(GetProcAddress(GetModuleHandleW(L"onnxruntime.dll"),"OrtSessionOptionsAppendExecutionProvider_DML"));
        if(!enable)return 3;
        bool found=false;
        for(UINT i=0;i<16;++i){
            ComPtr<IDXGIAdapter1> gpu;
            if(FAILED(factory->EnumAdapters1(i,&gpu)))break;
            DXGI_ADAPTER_DESC1 desc{};
            if(FAILED(gpu->GetDesc1(&desc)) || desc.Flags&DXGI_ADAPTER_FLAG_SOFTWARE)continue;
            auto status=enable(options,static_cast<int>(i));
            if(!status){found=true;break;}
            Ort::GetApi().ReleaseStatus(status);
        }
        if(!found)return 4;
    }
    Ort::Session session(env,L"portrait.onnx",options);
    Ort::AllocatorWithDefaultOptions alloc;
    auto in=session.GetInputNameAllocated(0,alloc);
    auto out=session.GetOutputNameAllocated(0,alloc);
    const char* inputs[]={in.get()};
    const char* outputs[]={out.get()};
    constexpr size_t n=256*256;
    const int64_t shape[]={1,256,256,3};
    std::vector<unsigned char> rgba(n*4),alpha(n);
    std::vector<float> rgb(n*3);
    auto memory=Ort::MemoryInfo::CreateCpu(OrtArenaAllocator,OrtMemTypeDefault);
    auto tensor=Ort::Value::CreateTensor<float>(memory,rgb.data(),rgb.size(),shape,4);
    while(fread(rgba.data(),1,rgba.size(),stdin)==rgba.size()){
        for(size_t i=0;i<n;++i)for(int c=0;c<3;++c)rgb[3*i+c]=rgba[4*i+c]/255.f;
        auto result=session.Run(Ort::RunOptions{nullptr},inputs,&tensor,1,outputs,1);
        auto dims=result[0].GetTensorTypeAndShapeInfo().GetShape();
        if(dims!=std::vector<int64_t>{1,256,256,6})return 5;
        const float* values=result[0].GetTensorData<float>();
        for(size_t i=0;i<n;++i){
            // MediaPipe's multiclass head returns logits. Normalize all six classes.
            const float* cls=values+6*i;
            const float top=*std::max_element(cls,cls+6);
            float sum=0.f,background=0.f;
            for(size_t k=0;k<6;++k){
                float score=std::exp(cls[k]-top);
                if(k==0)background=score;
                sum+=score;
            }
            if(!std::isfinite(sum)||sum<=0.f)return 6;
            alpha[i]=static_cast<unsigned char>((1.f-background/sum)*255.f+.5f);
        }
        if(fwrite(alpha.data(),1,n,stdout)!=n || fflush(stdout))return 7;
    }
    return 0;
}catch(const std::exception& e){fprintf(stderr,"%s\n",e.what());return 1;}
