// LZ Loops • DeckLink output. stdin: straight RGBA frames. stdout: one ACK per frame.
#include "DeckLinkAPI.h"
#include <CoreFoundation/CoreFoundation.h>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
#include <thread>
#include <cstring>

template<class T> struct Ref {
    T* p=nullptr;
    ~Ref(){if(p)p->Release();}
    T* operator->() const { return p; }
    void** out(){return reinterpret_cast<void**>(&p);}
};
struct Mode {const char* name; BMDDisplayMode id;};
const Mode modes[]={{"1080p24",bmdModeHD1080p24},{"1080p25",bmdModeHD1080p25},
    {"1080p29.97",bmdModeHD1080p2997},{"1080p30",bmdModeHD1080p30},{"1080p50",bmdModeHD1080p50},
    {"1080p59.94",bmdModeHD1080p5994},{"1080p60",bmdModeHD1080p6000},
    {"1080i50",bmdModeHD1080i50},{"1080i59.94",bmdModeHD1080i5994}};
constexpr int W=1920,H=1080,bytes=W*H*4;
int fail(const char* msg){fprintf(stderr,"LZ: %s\n",msg);return 1;}
struct Port {
    Ref<IDeckLinkOutput> out;
    Ref<IDeckLinkKeyer> key;
    Ref<IDeckLinkMutableVideoFrame> frame;
    unsigned char* pixels=nullptr;
    bool enabled=false,keying=false;
    ~Port(){
        if(enabled && pixels){memset(pixels,0,bytes); out->DisplayVideoFrameSync(frame.p);}
        if(keying)key->Disable();
        if(enabled)out->DisableVideoOutput();
    }
    bool open(IDeckLink* d,BMDDisplayMode mode,bool external){
        if(d->QueryInterface(IID_IDeckLinkOutput,out.out())!=S_OK)return false;
        bool supported=false;
        if(out->DoesSupportVideoMode(bmdVideoConnectionUnspecified,mode,bmdFormat8BitBGRA,
           bmdNoVideoOutputConversion,external?bmdSupportedVideoModeKeying:bmdSupportedVideoModeDefault,
           nullptr,&supported)!=S_OK || !supported)return false;
        if(out->EnableVideoOutput(mode,bmdVideoOutputFlagDefault)!=S_OK)return false;
        enabled=true;
        if(out->CreateVideoFrame(W,H,W*4,bmdFormat8BitBGRA,bmdFrameFlagDefault,&frame.p)!=S_OK)return false;
        void* data=nullptr;
        if(frame->GetBytes(&data)!=S_OK || !data)return false;
        pixels=static_cast<unsigned char*>(data);
        memset(pixels,0,bytes);
        if(external){
            if(d->QueryInterface(IID_IDeckLinkKeyer,key.out())!=S_OK || key->Enable(true)!=S_OK)return false;
            keying=true;
            if(key->SetLevel(255)!=S_OK)return false;
        }
        return out->DisplayVideoFrameSync(frame.p)==S_OK;
    }
    bool display(){return out->DisplayVideoFrameSync(frame.p)==S_OK;}
};
static void convert(const unsigned char* src,unsigned char* fill,unsigned char* key,int n){
    for(int i=0;i<n;i+=4){
        int a=src[i+3];
        for(int j=0;j<3;j++)fill[i+j]=(src[i+2-j]*a+127)/255;
        fill[i+3]=key?255:a;
        if(key){key[i]=key[i+1]=key[i+2]=a;key[i+3]=255;}
    }
}
int main(int argc,char** argv){
    if(argc==2 && !strcmp(argv[1],"--test")){
        unsigned char src[]={200,80,20,128,255,255,255,0},f[8],k[8];
        convert(src,f,k,8);
        if(f[0]!=10||f[1]!=40||f[2]!=100||k[0]!=128||k[2]!=128||f[4]||k[4])return 1;
        convert(src,f,nullptr,8);return f[3]!=128||f[7]!=0;
    }
    bool list=argc==2&&!strcmp(argv[1],"--list");
    if(!list && argc!=4)return fail("Ausgabeparameter fehlen.");
    Ref<IDeckLinkIterator> iter;
    iter.p=CreateDeckLinkIteratorInstance();
    if(!iter.p)return fail("Blackmagic Desktop Video nicht verfügbar.");
    int fi=list?-1:atoi(argv[1]),ki=list?-1:atoi(argv[2]);
    BMDDisplayMode mode=bmdModeUnknown;
    if(!list)for(auto m:modes)if(!strcmp(m.name,argv[3]))mode=m.id;
    Port fill,key;
    if(list)printf("[");
    int count=0;
    for(int i=0;;i++){
        Ref<IDeckLink> d;
        if(iter->Next(&d.p)!=S_OK)break;
        Ref<IDeckLinkProfileAttributes> attr;
        int64_t caps=0;bool external=false;
        if(d->QueryInterface(IID_IDeckLinkProfileAttributes,attr.out())!=S_OK)continue;
        attr->GetInt(BMDDeckLinkVideoIOSupport,&caps);
        if(!(caps&bmdDeviceSupportsPlayback))continue;
        attr->GetFlag(BMDDeckLinkSupportsExternalKeying,&external);
        if(list){
            CFStringRef cf=nullptr; char name[512]="DeckLink";
            if(d->GetDisplayName(&cf)==S_OK&&cf){
                CFStringGetCString(cf,name,sizeof name,kCFStringEncodingUTF8);CFRelease(cf);
            }
            for(char* p=name;*p;p++)if(*p=='"'||*p=='\\'||(unsigned char)*p<32)*p=' ';
            printf("%s{\"id\":%d,\"name\":\"%s\",\"external\":%s}",count++?",":"",i,name,external?"true":"false");
        }else if(i==fi){
            if((ki<0&&!external)||!fill.open(d.p,mode,ki<0))return fail("Fill oder External Keyer nicht verfügbar. Modus und Kartenprofil prüfen.");
        }else if(i==ki && !key.open(d.p,mode,false))return fail("Key-Ausgang nicht verfügbar. Modus und Kartenprofil prüfen.");
    }
    if(list){puts("]");return 0;}
    if(!fill.pixels || (ki>=0&&!key.pixels))return fail("Ausgänge fehlen oder sind identisch.");
    std::vector<unsigned char> data(bytes);
    puts("ready");fflush(stdout);
    while(fread(data.data(),1,bytes,stdin)==bytes){
        convert(data.data(),fill.pixels,key.pixels,bytes);
        bool ok=true;
        std::thread second;
        if(ki>=0)second=std::thread([&](){ok=key.display();});
        bool first=fill.display();
        if(second.joinable())second.join();
        if(!first||!ok)return fail("DeckLink hat die Ausgabe abgebrochen.");
        puts("frame");fflush(stdout);
    }
    return 0;
}
