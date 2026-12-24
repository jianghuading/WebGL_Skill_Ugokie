/** rig.json を書く Python ツールと、このエンジンの間のデータ仕様。 */






                                  

                            


/** ひとりでに動くものは、すべてこの秒数で繰り返す。継ぎ目のないループとして書き出せる。 */
export const LOOP = 8;







                       

                                    

                      

                              

                          

                   

                         

                               

                                  

                                   


                                     

                                                     

                      





                       




                  


                            

                   






                                         

                      

                                     

                    

                                                

                                     








             

                     





                                             

                       








                     

                           



export const NEUTRAL                   = Object.freeze({
  headX: 0, headY: 0, headZ: 0, bodyX: 0, bodyZ: 0, breath: 0,
  eyeL: 1, eyeR: 1, gazeX: 0, gazeY: 0, smileEyes: 0,
  browY: 0, browAngle: 0, mouthOpen: 0, mouthForm: 0, armL: 0, armR: 0,
  forearm: 0, hand: 0, bow: 0, hop: 0, lift: 0,
});

export const RANGES                                                            = Object.freeze({
  headX: [-30, 30], headY: [-30, 30], headZ: [-30, 30], bodyX: [-10, 10], bodyZ: [-10, 10],
  breath: [0, 1], eyeL: [0, 1.15], eyeR: [0, 1.15], gazeX: [-1, 1], gazeY: [-1, 1],
  smileEyes: [0, 1], browY: [-1, 1], browAngle: [-1, 1], mouthOpen: [0, 1], mouthForm: [-1, 1],
  armL: [-1, 1], armR: [-1, 1], forearm: [-1, 1], hand: [-1, 1], bow: [0, 1], hop: [0, 1], lift: [0, 1],
});
